const iconDefault = {
  16: '../icons/icon16.png',
  32: '../icons/icon32.png',
  48: '../icons/icon48.png',
  128: '../icons/icon128.png',
}

const iconDisabled = {
  16: '../icons/icon16-disabled.png',
  32: '../icons/icon32-disabled.png',
  48: '../icons/icon48-disabled.png',
  128: '../icons/icon128-disabled.png',
}

function getStorageKey(tab) {
  const { protocol, host } = new URL(tab.url)
  return `disabled:${host || protocol}`
}

async function isEnabled(tab) {
  const key = getStorageKey(tab)
  const stored = await chrome.storage.local.get(key)
  return !stored[key]
}

chrome.action.onClicked.addListener(async (tab) => {
  try {
    if (!/^(https?|file):/.test(tab.url || '')) return
    const key = getStorageKey(tab)
    // Content scripts listen for storage changes and request their new status.
    if (await isEnabled(tab)) {
      await chrome.storage.local.set({ [key]: true })
    } else {
      await chrome.storage.local.remove(key)
    }
  } catch (err) {
    console.trace(err)
  }
})

async function getStatus(sender) {
  const enabled = await isEnabled(sender.tab)
  if (sender.frameId === 0) {
    await chrome.action.setIcon({
      tabId: sender.tab.id,
      path: enabled ? iconDefault : iconDisabled,
    })
  }
  return enabled
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action !== 'get-status') return
  getStatus(sender).then(
    (enabled) => sendResponse({ enabled }),
    (err) => {
      console.trace(err)
      sendResponse({ enabled: true })
    }
  )
  // Keeps the message channel open for the asynchronous response.
  return true
})
