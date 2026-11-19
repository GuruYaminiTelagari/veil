/**
 * Veil Chrome Extension — Background Service Worker (Manifest V3)
 */

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'veil-send-selection',
    title: '🛡️ Send selection to Veil Vault',
    contexts: ['selection']
  });

  // Enable side panel on action click
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'veil-send-selection' && tab && tab.id) {
    const selectedText = info.selectionText || '';
    // Store in extension local storage for sidepanel pickup
    await chrome.storage.local.set({ pendingVaultText: selectedText, sourceUrl: tab.url || '' });
    // Open side panel
    await chrome.sidePanel.open({ tabId: tab.id });
  }
});
