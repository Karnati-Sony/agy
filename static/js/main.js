// ==========================================================================
// App State Management
// ==========================================================================
const state = {
    notes: [],
    selectedUpdate: null,
    selectedEntry: null,
    selectedTemplate: 'pro', // Default template
};

// DOM Elements
const elements = {
    refreshBtn: document.getElementById('refreshBtn'),
    spinnerIcon: document.getElementById('spinnerIcon'),
    statusText: document.getElementById('statusText'),
    statusContainer: document.getElementById('statusContainer'),
    updateCountBadge: document.getElementById('updateCountBadge'),
    skeletonLoader: document.getElementById('skeletonLoader'),
    notesTimeline: document.getElementById('notesTimeline'),
    
    // Composer elements
    composerCard: document.getElementById('composerCard'),
    composerEmptyState: document.getElementById('composerEmptyState'),
    composerActiveState: document.getElementById('composerActiveState'),
    composerCategoryBadge: document.getElementById('composerCategoryBadge'),
    composerDate: document.getElementById('composerDate'),
    tweetTextarea: document.getElementById('tweetTextarea'),
    charCounter: document.getElementById('charCounter'),
    composerWarning: document.getElementById('composerWarning'),
    btnSendTweet: document.getElementById('btnSendTweet'),
    btnResetTweet: document.getElementById('btnResetTweet'),
    
    // Template chips
    btnTemplatePro: document.getElementById('btnTemplatePro'),
    btnTemplateAlert: document.getElementById('btnTemplateAlert'),
    btnTemplateShort: document.getElementById('btnTemplateShort')
};

// ==========================================================================
// Initialization & Event Listeners
// ==========================================================================
document.addEventListener('DOMContentLoaded', () => {
    // Initial fetch of release notes
    fetchReleaseNotes(false);

    // Refresh button click event
    elements.refreshBtn.addEventListener('click', () => {
        fetchReleaseNotes(true);
    });

    // Textarea character count event
    elements.tweetTextarea.addEventListener('input', () => {
        updateCharCounter();
    });

    // Reset button event
    elements.btnResetTweet.addEventListener('click', () => {
        if (state.selectedUpdate && state.selectedEntry) {
            applyTemplate();
        }
    });

    // Send tweet event
    elements.btnSendTweet.addEventListener('click', () => {
        openTwitterIntent();
    });

    // Template chip events
    setupTemplateChips();
});

// ==========================================================================
// Template Selectors Setup
// ==========================================================================
function setupTemplateChips() {
    const chips = [elements.btnTemplatePro, elements.btnTemplateAlert, elements.btnTemplateShort];
    
    chips.forEach(chip => {
        chip.addEventListener('click', (e) => {
            // Remove active class from all template buttons
            chips.forEach(c => c.classList.remove('active'));
            
            // Add active class to clicked button
            e.currentTarget.classList.add('active');
            
            // Update state
            state.selectedTemplate = e.currentTarget.dataset.template;
            
            // Reapply template to text area
            applyTemplate();
        });
    });
}

// ==========================================================================
// API Handlers (Fetch release notes)
// ==========================================================================
async function fetchReleaseNotes(forceRefresh = false) {
    try {
        // Toggle loader UI states
        elements.refreshBtn.classList.add('loading');
        elements.refreshBtn.disabled = true;
        elements.notesTimeline.classList.add('hidden');
        elements.skeletonLoader.classList.remove('hidden');
        elements.statusText.textContent = "Updating feed...";
        
        // Reset status indicator class
        const statusDot = elements.statusContainer.querySelector('.status-dot');
        statusDot.className = 'status-dot pulsing';
        
        const url = `/api/notes${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.success) {
            state.notes = data.entries;
            
            // Check warnings from API (e.g. cache fallback warning)
            if (data.warning) {
                console.warn(data.warning);
                elements.statusText.textContent = "Offline fallback active";
                statusDot.className = 'status-dot warning';
            } else {
                elements.statusText.textContent = `Last synced: ${new Date(data.last_fetched).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}`;
                statusDot.className = 'status-dot';
            }
            
            renderTimeline();
        } else {
            throw new Error(data.error || "Unknown server error");
        }
    } catch (error) {
        console.error("Failed to fetch release notes:", error);
        elements.statusText.textContent = "Sync failed";
        const statusDot = elements.statusContainer.querySelector('.status-dot');
        statusDot.className = 'status-dot warning';
        
        // If we don't have notes, display error in timeline area
        if (state.notes.length === 0) {
            elements.notesTimeline.innerHTML = `
                <div class="composer-empty-state">
                    <div class="empty-icon" style="color: var(--color-fixed); border-color: rgba(239, 68, 68, 0.2)">
                        <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="12" y1="8" x2="12" y2="12"></line>
                            <line x1="12" y1="16" x2="12.01" y2="16"></line>
                        </svg>
                    </div>
                    <h3>Failed to Load Feed</h3>
                    <p>${error.message}. Please check your internet connection and try refreshing.</p>
                </div>
            `;
            elements.notesTimeline.classList.remove('hidden');
        }
    } finally {
        elements.refreshBtn.classList.remove('loading');
        elements.refreshBtn.disabled = false;
        elements.skeletonLoader.classList.add('hidden');
        if (state.notes.length > 0) {
            elements.notesTimeline.classList.remove('hidden');
        }
    }
}

// ==========================================================================
// DOM Rendering (Timeline generator)
// ==========================================================================
function renderTimeline() {
    elements.notesTimeline.innerHTML = '';
    let totalUpdates = 0;
    
    state.notes.forEach(entry => {
        if (!entry.updates || entry.updates.length === 0) return;
        
        totalUpdates += entry.updates.length;
        
        // Create Date Group
        const dateGroup = document.createElement('div');
        dateGroup.className = 'timeline-date-group';
        
        // Create Date Header
        const dateHeader = document.createElement('div');
        dateHeader.className = 'timeline-date-header';
        
        const dateText = document.createElement('span');
        dateText.className = 'date-text';
        dateText.textContent = entry.formatted_date;
        
        dateHeader.appendChild(dateText);
        dateGroup.appendChild(dateHeader);
        
        // Render updates inside this group
        entry.updates.forEach(update => {
            const card = document.createElement('div');
            card.className = 'update-card';
            card.dataset.id = update.id;
            
            // Check if this card was the previously selected one (to persist state on refresh)
            if (state.selectedUpdate && state.selectedUpdate.id === update.id) {
                card.classList.add('selected');
                // Update pointers to point to fresh objects from current request
                state.selectedUpdate = update;
                state.selectedEntry = entry;
            }
            
            // Get proper badge class
            const categoryClass = getCategoryClass(update.category);
            
            card.innerHTML = `
                <div class="update-card-header">
                    <span class="badge ${categoryClass}">${update.category}</span>
                    <span class="select-indicator">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                    </span>
                </div>
                <div class="update-card-content">
                    ${update.html}
                </div>
            `;
            
            // Click Handler
            card.addEventListener('click', (e) => {
                // Prevent trigger if a link in the card was clicked
                if (e.target.tagName.toLowerCase() === 'a') return;
                
                selectUpdate(update, entry, card);
            });
            
            dateGroup.appendChild(card);
        });
        
        elements.notesTimeline.appendChild(dateGroup);
    });
    
    // Update total count badge
    elements.updateCountBadge.textContent = `${totalUpdates} Update${totalUpdates !== 1 ? 's' : ''}`;
    
    // If a card was selected before refresh, apply templates again to ensure sync
    if (state.selectedUpdate) {
        applyTemplate();
    }
}

// Helper for category classes
function getCategoryClass(category) {
    const cat = category.toLowerCase();
    if (cat.includes('feature')) return 'badge-feature';
    if (cat.includes('change') || cat.includes('update')) return 'badge-changed';
    if (cat.includes('deprecat') || cat.includes('remov')) return 'badge-deprecated';
    if (cat.includes('fix') || cat.includes('issue') || cat.includes('bug')) return 'badge-fixed';
    return 'badge-general';
}

// ==========================================================================
// Selection Logic
// ==========================================================================
function selectUpdate(update, entry, cardElement) {
    // Check if clicking already selected card
    if (state.selectedUpdate && state.selectedUpdate.id === update.id) {
        // Deselect
        cardElement.classList.remove('selected');
        state.selectedUpdate = null;
        state.selectedEntry = null;
        
        // Return Composer to Empty State
        elements.composerEmptyState.classList.remove('hidden');
        elements.composerActiveState.classList.add('hidden');
        return;
    }
    
    // Remove selected class from all cards
    document.querySelectorAll('.update-card').forEach(c => c.classList.remove('selected'));
    
    // Select clicked card
    cardElement.classList.add('selected');
    state.selectedUpdate = update;
    state.selectedEntry = entry;
    
    // Show composer details
    elements.composerEmptyState.classList.add('hidden');
    elements.composerActiveState.classList.remove('hidden');
    
    // Set metadata on composer
    elements.composerCategoryBadge.textContent = update.category;
    elements.composerCategoryBadge.className = `badge ${getCategoryClass(update.category)}`;
    elements.composerDate.textContent = entry.formatted_date;
    
    // Apply default/selected template
    applyTemplate();
}

// ==========================================================================
// Tweet Template Operations
// ==========================================================================
function applyTemplate() {
    if (!state.selectedUpdate || !state.selectedEntry) return;
    
    const update = state.selectedUpdate;
    const entry = state.selectedEntry;
    
    // X handles links as exactly 23 characters
    const xUrlCharCount = 23;
    const maxTweetLength = 280;
    
    let draftText = "";
    const cleanText = update.text;
    const date = entry.formatted_date;
    const url = entry.link || "https://docs.cloud.google.com/bigquery/docs/release-notes";
    
    if (state.selectedTemplate === 'pro') {
        // Format: "BigQuery [Category] Update ([Date]): [Text] [URL]"
        const prefix = `BigQuery ${update.category} Update (${date}): `;
        const suffix = ` ${url}`;
        
        // Calculate maximum allowed length for the text body:
        // maxLen - prefixLength - 23 (url) - 1 (space separator)
        const allowedBodyLen = maxTweetLength - prefix.length - xUrlCharCount - 1;
        let truncatedBody = cleanText;
        
        if (truncatedBody.length > allowedBodyLen) {
            truncatedBody = truncatedBody.substring(0, allowedBodyLen - 3) + "...";
        }
        
        draftText = prefix + truncatedBody + suffix;
        
    } else if (state.selectedTemplate === 'alert') {
        // Format: "🚀 New in #BigQuery: [Text]\n\nRead more: [URL] #GoogleCloud"
        const prefix = `🚀 New in #BigQuery: `;
        const suffix = `\n\nRead more: ${url} #GoogleCloud`;
        
        // Calculate allowed text body length:
        // Suffix length contains actual URL characters, but it will count as 23 characters.
        const suffixBaseLength = suffix.length - url.length;
        const allowedBodyLen = maxTweetLength - prefix.length - suffixBaseLength - xUrlCharCount;
        let truncatedBody = cleanText;
        
        if (truncatedBody.length > allowedBodyLen) {
            truncatedBody = truncatedBody.substring(0, allowedBodyLen - 3) + "...";
        }
        
        draftText = prefix + truncatedBody + suffix;
        
    } else {
        // Format: "BQ Update: [Text] [URL]"
        const prefix = `BQ Update: `;
        const suffix = ` ${url}`;
        
        const allowedBodyLen = maxTweetLength - prefix.length - xUrlCharCount - 1;
        let truncatedBody = cleanText;
        
        if (truncatedBody.length > allowedBodyLen) {
            truncatedBody = truncatedBody.substring(0, allowedBodyLen - 3) + "...";
        }
        
        draftText = prefix + truncatedBody + suffix;
    }
    
    elements.tweetTextarea.value = draftText;
    updateCharCounter();
}

function updateCharCounter() {
    const text = elements.tweetTextarea.value;
    
    // We must count URL length as 23 characters instead of their actual length for X
    let effectiveLength = text.length;
    
    if (state.selectedEntry && state.selectedEntry.link) {
        const url = state.selectedEntry.link;
        // Count URL instances and replace their character contribution
        const urlCount = (text.match(new RegExp(escapeRegExp(url), 'g')) || []).length;
        if (urlCount > 0) {
            effectiveLength = (text.length - (url.length * urlCount)) + (23 * urlCount);
        }
    }
    
    elements.charCounter.textContent = `${effectiveLength} / 280`;
    
    // Update styles if too long
    if (effectiveLength > 280) {
        elements.charCounter.classList.add('warning');
        elements.composerWarning.classList.remove('hidden');
    } else {
        elements.charCounter.classList.remove('warning');
        elements.composerWarning.classList.add('hidden');
    }
}

// Utility to escape regex special characters
function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ==========================================================================
// Sharing Intent (Twitter/X Window)
// ==========================================================================
function openTwitterIntent() {
    const text = elements.tweetTextarea.value;
    if (!text.trim()) return;
    
    const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    
    // Open new tab
    window.open(intentUrl, '_blank', 'noopener,noreferrer,width=550,height=420');
}
