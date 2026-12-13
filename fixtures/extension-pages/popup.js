const toggle = document.getElementById('toggle');
const status = document.getElementById('status');

async function refresh() {
  const { enabled } = await chrome.storage.local.get('enabled');
  toggle.setAttribute('aria-pressed', String(!!enabled));
  toggle.textContent = enabled ? 'Disable feature' : 'Enable feature';
  status.textContent = enabled ? 'Feature is ON' : 'Feature is OFF';
}

toggle.addEventListener('click', async () => {
  const { enabled } = await chrome.storage.local.get('enabled');
  await chrome.storage.local.set({ enabled: !enabled });
  await refresh();
});

refresh();
