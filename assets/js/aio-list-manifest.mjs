const manifestUrl = 'https://raw.githubusercontent.com/OliOli2013/PanelAIO-Lists/main/manifest.json';

export async function fetchListManifest() {
  const response = await fetch(manifestUrl, { cache: 'no-store' });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const items = await response.json();
  if (!Array.isArray(items)) throw new Error('Nieprawidłowy manifest');
  return items.filter(item => item && typeof item === 'object' && !Array.isArray(item));
}
