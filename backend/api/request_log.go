package api

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	maxImageRequestLogEntries = 200
	logFilePrefix             = "request_"
	logFileSuffix             = ".log"
	retentionDays             = 14
)

type imageRequestLogEntry struct {
	ID             string `json:"id"`
	StartedAt      string `json:"startedAt"`
	FinishedAt     string `json:"finishedAt"`
	Endpoint       string `json:"endpoint"`
	Operation      string `json:"operation"`
	ImageMode      string `json:"imageMode"`
	Direction      string `json:"direction"`
	Route          string `json:"route"`
	CPASubroute    string `json:"cpaSubroute,omitempty"`
	AccountType    string `json:"accountType,omitempty"`
	AccountEmail   string `json:"accountEmail,omitempty"`
	AccountFile    string `json:"accountFile,omitempty"`
	RequestedModel string `json:"requestedModel,omitempty"`
	UpstreamModel  string `json:"upstreamModel,omitempty"`
	ImageToolModel string `json:"imageToolModel,omitempty"`
	Size           string `json:"size,omitempty"`
	Quality        string `json:"quality,omitempty"`
	PromptLength   int    `json:"promptLength,omitempty"`
	Preferred      bool   `json:"preferred"`
	Success        bool   `json:"success"`
	Error          string `json:"error,omitempty"`
}

type imageRequestLogStore struct {
	mu          sync.Mutex
	items       []imageRequestLogEntry
	logDir      string
	lastCleanup time.Time
}

func newImageRequestLogStore(logDir string) *imageRequestLogStore {
	store := &imageRequestLogStore{
		items:  make([]imageRequestLogEntry, 0, maxImageRequestLogEntries),
		logDir: logDir,
	}
	if logDir != "" {
		_ = os.MkdirAll(logDir, 0755)
		store.load()
		store.cleanup()
	}
	return store
}

func (s *imageRequestLogStore) load() {
	s.mu.Lock()
	defer s.mu.Unlock()

	files, err := os.ReadDir(s.logDir)
	if err != nil {
		return
	}

	var logFiles []string
	for _, f := range files {
		if !f.IsDir() && strings.HasPrefix(f.Name(), logFilePrefix) && strings.HasSuffix(f.Name(), logFileSuffix) {
			logFiles = append(logFiles, f.Name())
		}
	}
	// Sort files by name descending to get newest files first
	sort.Sort(sort.Reverse(sort.StringSlice(logFiles)))

	for _, fileName := range logFiles {
		if len(s.items) >= maxImageRequestLogEntries {
			break
		}
		s.loadFromFile(filepath.Join(s.logDir, fileName))
	}
}

func (s *imageRequestLogStore) loadFromFile(path string) {
	file, err := os.Open(path)
	if err != nil {
		return
	}
	defer file.Close()

	var entries []imageRequestLogEntry
	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		var entry imageRequestLogEntry
		if err := json.Unmarshal(scanner.Bytes(), &entry); err == nil {
			entries = append(entries, entry)
		}
	}

	// File entries are Oldest -> Newest. We append to s.items in Newest -> Oldest order.
	for i := len(entries) - 1; i >= 0; i-- {
		if len(s.items) >= maxImageRequestLogEntries {
			break
		}
		s.items = append(s.items, entries[i])
	}
}

func (s *imageRequestLogStore) add(entry imageRequestLogEntry) {
	if s == nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	if strings.TrimSpace(entry.ID) == "" {
		entry.ID = fmt.Sprintf("req_%d", time.Now().UnixNano())
	}

	// Update memory cache (Newest first)
	s.items = append([]imageRequestLogEntry{entry}, s.items...)
	if len(s.items) > maxImageRequestLogEntries {
		s.items = s.items[:maxImageRequestLogEntries]
	}

	// Write to file
	if s.logDir != "" {
		s.writeToFile(entry)
		if time.Since(s.lastCleanup) > 1*time.Hour {
			go s.cleanup()
		}
	}
}

func (s *imageRequestLogStore) writeToFile(entry imageRequestLogEntry) {
	fileName := logFilePrefix + time.Now().Format("2006-01-02") + logFileSuffix
	path := filepath.Join(s.logDir, fileName)

	data, err := json.Marshal(entry)
	if err != nil {
		return
	}

	f, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0644)
	if err != nil {
		return
	}
	defer f.Close()

	_, _ = f.Write(data)
	_, _ = f.Write([]byte("\n"))
}

func (s *imageRequestLogStore) cleanup() {
	if s == nil || s.logDir == "" {
		return
	}
	s.mu.Lock()
	s.lastCleanup = time.Now()
	s.mu.Unlock()

	files, err := os.ReadDir(s.logDir)
	if err != nil {
		return
	}

	cutoff := time.Now().AddDate(0, 0, -retentionDays)
	for _, f := range files {
		if f.IsDir() || !strings.HasPrefix(f.Name(), logFilePrefix) || !strings.HasSuffix(f.Name(), logFileSuffix) {
			continue
		}

		// Parse date from filename: request_2024-04-25.log
		datePart := strings.TrimSuffix(strings.TrimPrefix(f.Name(), logFilePrefix), logFileSuffix)
		fileDate, err := time.Parse("2006-01-02", datePart)
		if err != nil {
			continue
		}

		if fileDate.Before(cutoff) {
			_ = os.Remove(filepath.Join(s.logDir, f.Name()))
		}
	}
}

func (s *imageRequestLogStore) list(limit int) []imageRequestLogEntry {
	if s == nil {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	if limit <= 0 || limit > len(s.items) {
		limit = len(s.items)
	}
	out := make([]imageRequestLogEntry, limit)
	copy(out, s.items[:limit])
	return out
}
