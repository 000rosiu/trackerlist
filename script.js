document.addEventListener('DOMContentLoaded', () => {
    const trackerList = document.getElementById('tracker-list');
    const copyButton = document.getElementById('copy-button');
    const exportButton = document.getElementById('export-button');
    const refreshButton = document.getElementById('refresh-button');
    const statusPanel = document.getElementById('status-panel');
    const trackerStats = document.getElementById('tracker-stats');
    const statsExtended = document.getElementById('stats-extended');
    
    const filterHttp = document.getElementById('filter-http');
    const filterUdp = document.getElementById('filter-udp');
    const filterWs = document.getElementById('filter-ws');
    const enableCache = document.getElementById('enable-cache');

    const trackerUrls = [
        'https://cf.trackerslist.com/all.txt',
        'https://raw.githubusercontent.com/ngosang/trackerslist/master/trackers_all.txt',
        'https://raw.githubusercontent.com/XIU2/TrackersListCollection/refs/heads/master/all.txt'
    ];

    let isLoading = false;
    let lastFetchTime = null;
    let allTrackers = [];
    let filteredTrackers = [];
    let currentLang = localStorage.getItem('lang') || 'pl';
    
    const CACHE_KEY = 'trackers_cache';
    const CACHE_TIME_KEY = 'trackers_cache_time';
    const CACHE_DURATION = 60 * 60 * 1000;

    const translations = {
        pl: {
            title: 'Lista Torrent Trackerów',
            subtitle: 'Aktualne trackery z wielu źródeł - gotowe do skopiowania',
            filterTitle: 'Filtrowanie',
            optionsTitle: 'Opcje',
            labelCache: 'Używaj cache (szybsze ładowanie)',
            btnCopy: 'Skopiuj',
            btnExport: 'Pobierz',
            btnRefresh: 'Odśwież',
            placeholder: 'Ładowanie trackerów...',
            loading: 'Ładowanie trackerów...',
            source: 'Źródło',
            waiting: 'Oczekiwanie...',
            loadingSource: 'Ładowanie...',
            downloaded: 'Pobrano',
            error: 'Błąd',
            statAll: 'Wszystkie',
            statsDownloaded: 'Pobrano {0} trackerów | Unikalnych: {1} | Usunięto duplikatów: {2}',
            statsCache: 'Pobrano {0} trackerów (z cache)',
            statsFiltered: 'Wyświetlane: {0} z {1} trackerów',
            errorNoTrackers: 'Nie udało się pobrać żadnych trackerów. Sprawdź połączenie internetowe i spróbuj ponownie.',
            errorGeneral: 'Wystąpił nieoczekiwany błąd. Spróbuj ponownie później.',
            errorData: 'Błąd pobierania danych.',
            copied: 'Skopiowano!',
            copyError: 'Nie udało się skopiować do schowka. Spróbuj ponownie.'
        },
        en: {
            title: 'Torrent Tracker List',
            subtitle: 'Current trackers from multiple sources - ready to copy',
            filterTitle: 'Filtering',
            optionsTitle: 'Options',
            labelCache: 'Use cache (faster loading)',
            btnCopy: 'Copy',
            btnExport: 'Download',
            btnRefresh: 'Refresh',
            placeholder: 'Loading trackers...',
            loading: 'Loading trackers...',
            source: 'Source',
            waiting: 'Waiting...',
            loadingSource: 'Loading...',
            downloaded: 'Downloaded',
            error: 'Error',
            statAll: 'All',
            statsDownloaded: 'Downloaded {0} trackers | Unique: {1} | Duplicates removed: {2}',
            statsCache: 'Loaded {0} trackers (from cache)',
            statsFiltered: 'Showing: {0} of {1} trackers',
            errorNoTrackers: 'Failed to download any trackers. Check your internet connection and try again.',
            errorGeneral: 'An unexpected error occurred. Please try again later.',
            errorData: 'Error fetching data.',
            copied: 'Copied!',
            copyError: 'Failed to copy to clipboard. Please try again.'
        }
    };

    function t(key, ...args) {
        let text = translations[currentLang][key] || key;
        args.forEach((arg, i) => {
            text = text.replace(`{${i}}`, arg);
        });
        return text;
    }

    function updateLanguage() {
        document.getElementById('main-title').textContent = t('title');
        document.getElementById('subtitle').textContent = t('subtitle');
        document.getElementById('filter-title').textContent = t('filterTitle');
        document.getElementById('options-title').textContent = t('optionsTitle');
        document.getElementById('label-cache').textContent = t('labelCache');
        document.getElementById('btn-copy').textContent = t('btnCopy');
        document.getElementById('btn-export').textContent = t('btnExport');
        document.getElementById('btn-refresh').textContent = t('btnRefresh');
        document.getElementById('tracker-list').placeholder = t('placeholder');
        document.getElementById('lang-toggle').innerHTML = currentLang === 'pl' ? '🇬🇧 EN' : '🇵🇱 PL';
        
        if (allTrackers.length > 0) {
            const stats = analyzeTrackers(allTrackers);
            displayExtendedStats(stats);
            
            const filtered = analyzeTrackers(filteredTrackers);
            if (filteredTrackers.length !== allTrackers.length) {
                trackerStats.textContent = ` ${t('statsFiltered', filtered.total, stats.total)}`;
            } else {
                const wasFromCache = trackerStats.textContent.includes('cache') || trackerStats.textContent.includes('Cache');
                if (wasFromCache) {
                    trackerStats.textContent = ` ${t('statsCache', stats.total)}`;
                } else {
                    const totalFetched = stats.total;
                    trackerStats.textContent = ` ${t('statsDownloaded', totalFetched, stats.total, 0)}`;
                }
            }
        }
        
        const indicators = statusPanel.querySelectorAll('.status-indicator');
        indicators.forEach((indicator, index) => {
            const text = indicator.textContent;
            if (text.includes('Oczekiwanie') || text.includes('Waiting')) {
                indicator.textContent = `${t('source')} ${index + 1}: ${t('waiting')}`;
            } else if (text.includes('Ładowanie') || text.includes('Loading')) {
                indicator.textContent = `${t('source')} ${index + 1}: ${t('loadingSource')}`;
            } else if (text.includes('✓')) {
                const count = text.match(/\d+$/)?.[0] || '0';
                indicator.textContent = `${t('source')} ${index + 1}: ✓ ${t('downloaded')} ${count}`;
            } else if (text.includes('✗')) {
                indicator.textContent = `${t('source')} ${index + 1}: ✗ ${t('error')}`;
            }
        });
    }

    document.getElementById('lang-toggle').addEventListener('click', () => {
        currentLang = currentLang === 'pl' ? 'en' : 'pl';
        localStorage.setItem('lang', currentLang);
        updateLanguage();
    });

    function loadFromCache() {
        try {
            const cacheTime = localStorage.getItem(CACHE_TIME_KEY);
            const cacheData = localStorage.getItem(CACHE_KEY);
            
            if (cacheTime && cacheData) {
                const age = Date.now() - parseInt(cacheTime);
                if (age < CACHE_DURATION) {
                    return JSON.parse(cacheData);
                }
            }
        } catch (e) {
            console.error('Błąd odczytu cache:', e);
        }
        return null;
    }

    function saveToCache(trackers) {
        try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(trackers));
            localStorage.setItem(CACHE_TIME_KEY, Date.now().toString());
        } catch (e) {
            console.error('Błąd zapisu cache:', e);
        }
    }

    function analyzeTrackers(trackers) {
        const stats = {
            http: 0,
            udp: 0,
            ws: 0,
            total: trackers.length
        };

        trackers.forEach(tracker => {
            if (tracker.startsWith('http')) stats.http++;
            else if (tracker.startsWith('udp')) stats.udp++;
            else if (tracker.startsWith('ws')) stats.ws++;
        });

        return stats;
    }

    function displayExtendedStats(stats) {
        statsExtended.innerHTML = `
            <div class="stat-item">
                <span class="stat-value">${stats.total}</span>
                <span class="stat-label">${t('statAll')}</span>
            </div>
            <div class="stat-item">
                <span class="stat-value">${stats.http}</span>
                <span class="stat-label">HTTP/HTTPS</span>
            </div>
            <div class="stat-item">
                <span class="stat-value">${stats.udp}</span>
                <span class="stat-label">UDP</span>
            </div>
            <div class="stat-item">
                <span class="stat-value">${stats.ws}</span>
                <span class="stat-label">WS/WSS</span>
            </div>
        `;
    }

    function applyFilters() {
        const showHttp = filterHttp.checked;
        const showUdp = filterUdp.checked;
        const showWs = filterWs.checked;

        filteredTrackers = allTrackers.filter(tracker => {
            if (tracker.startsWith('http') && showHttp) return true;
            if (tracker.startsWith('udp') && showUdp) return true;
            if ((tracker.startsWith('ws://') || tracker.startsWith('wss://')) && showWs) return true;
            return false;
        });

        trackerList.value = filteredTrackers.join('\r\n\r\n');
        
        const stats = analyzeTrackers(allTrackers);
        const filtered = analyzeTrackers(filteredTrackers);
        trackerStats.textContent = `📊 ${t('statsFiltered', filtered.total, stats.total)}`;
    }

    function exportToFile() {
        const date = new Date().toISOString().split('T')[0];
        const filename = `tracker-list-${date}.txt`;
        const blob = new Blob([trackerList.value], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    function setButtonsState(disabled) {
        copyButton.disabled = disabled;
        exportButton.disabled = disabled;
        refreshButton.disabled = disabled;
        isLoading = disabled;
    }

    function updateLastFetchTime() {
        lastFetchTime = new Date();
        const timeString = lastFetchTime.toLocaleTimeString('pl-PL');
        trackerStats.setAttribute('data-last-update', `Ostatnia aktualizacja: ${timeString}`);
    }

    async function fetchTrackers() {
        if (isLoading) return;
        
        const cached = enableCache.checked ? loadFromCache() : null;
        if (cached && cached.length > 0) {
            allTrackers = cached;
            filteredTrackers = [...allTrackers];
            trackerList.value = filteredTrackers.join('\r\n\r\n');
            
            const stats = analyzeTrackers(allTrackers);
            displayExtendedStats(stats);
            trackerStats.textContent = `📊 ${t('statsCache', stats.total)}`;
            updateLastFetchTime();
            
            statusPanel.style.display = 'none';
            return;
        }
        
        statusPanel.style.display = 'grid';
        setButtonsState(true);
        trackerList.value = t('loading');
        statusPanel.innerHTML = '';
        let allTrackersSet = new Set();

        const statusIndicators = trackerUrls.map((_, index) => {
            const indicator = document.createElement('div');
            indicator.classList.add('status-indicator');
            indicator.textContent = `${t('source')} ${index + 1}: ${t('waiting')}`;
            statusPanel.appendChild(indicator);
            return indicator;
        });

        const fetchWithTimeout = (url, timeout = 10000) => {
            return Promise.race([
                fetch(url),
                new Promise((_, reject) =>
                    setTimeout(() => reject(new Error('Przekroczono limit czasu odpowiedzi.')), timeout)
                )
            ]);
        };

        const fetchPromises = trackerUrls.map(async (url, index) => {
            const indicator = statusIndicators[index];
            indicator.textContent = `${t('source')} ${index + 1}: ${t('loadingSource')}`;

            try {
                const response = await fetchWithTimeout(url);
                
                if (!response.ok) {
                    throw new Error(`HTTP Error! Status: ${response.status}`);
                }
                
                const text = await response.text();
                const lines = text.split(/\s+/)
                    .map(line => line.trim())
                    .filter(line => line.length > 0 && 
                           (line.startsWith('http') || 
                            line.startsWith('udp') || 
                            line.startsWith('wss') ||
                            line.startsWith('ws')));
                
                if (lines.length > 0) {
                    indicator.textContent = `${t('source')} ${index + 1}: ✓ ${t('downloaded')} ${lines.length}`;
                    indicator.classList.add('success');
                    return lines;
                } else {
                    throw new Error('No valid trackers in response.');
                }

            } catch (error) {
                console.error(`Error fetching from ${url}:`, error);
                indicator.textContent = `${t('source')} ${index + 1}: ✗ ${t('error')}`;
                indicator.classList.add('error');
                return [];
            }
        });

        try {
            const results = await Promise.all(fetchPromises);
            let totalFetched = 0;
            
            results.forEach(trackerArray => {
                totalFetched += trackerArray.length;
                trackerArray.forEach(tracker => allTrackersSet.add(tracker));
            });

            const uniqueCount = allTrackersSet.size;
            const duplicatesCount = totalFetched - uniqueCount;

            if (uniqueCount > 0) {
                allTrackers = Array.from(allTrackersSet);
                filteredTrackers = [...allTrackers];
                
                if (enableCache.checked) {
                    saveToCache(allTrackers);
                }
                
                trackerList.value = filteredTrackers.join('\r\n\r\n');
                
                const stats = analyzeTrackers(allTrackers);
                displayExtendedStats(stats);
                
                trackerStats.textContent = `📊 ${t('statsDownloaded', totalFetched, uniqueCount, duplicatesCount)}`;
                updateLastFetchTime();
            } else {
                trackerList.value = t('errorNoTrackers');
                trackerStats.textContent = `⚠️ ${t('errorData')}`;
            }
        } catch (error) {
            console.error('General error:', error);
            trackerList.value = t('errorGeneral');
            trackerStats.textContent = `⚠️ ${t('errorData')}`;
        } finally {
            setButtonsState(false);
        }
    }

    copyButton.addEventListener('click', async () => {
        if (trackerList.value && !trackerList.value.includes(t('loading')) && !trackerList.value.includes(t('error'))) {
            try {
                await navigator.clipboard.writeText(trackerList.value);
                const originalHTML = copyButton.innerHTML;
                copyButton.innerHTML = `<span class="icon">✅</span> <span>${t('copied')}</span>`;
                copyButton.classList.add('success');
                
                setTimeout(() => {
                    copyButton.innerHTML = originalHTML;
                    copyButton.classList.remove('success');
                }, 2000);
            } catch (err) {
                console.error('Error copying to clipboard:', err);
                alert(t('copyError'));
            }
        }
    });

    refreshButton.addEventListener('click', fetchTrackers);

    filterHttp.addEventListener('change', applyFilters);
    filterUdp.addEventListener('change', applyFilters);
    filterWs.addEventListener('change', applyFilters);

    enableCache.addEventListener('change', () => {
        if (!enableCache.checked) {
            localStorage.removeItem(CACHE_KEY);
            localStorage.removeItem(CACHE_TIME_KEY);
        }
    });

    exportButton.addEventListener('click', exportToFile);

    updateLanguage();
    fetchTrackers();
});
