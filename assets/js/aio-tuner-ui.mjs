export function element(tag, value = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

export function link(label, href, className = 'button') {
  const node = element('a', label, className);
  node.href = href;
  return node;
}

export async function tunerApi(url, input) {
  const options = { cache:'no-store', credentials:'same-origin' };
  if (input) Object.assign(options, {
    method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify(input)
  });
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) {
    const error = new Error(data.error || 'Nie udało się wykonać operacji. Spróbuj ponownie.');
    error.status = response.status;
    throw error;
  }
  return data;
}

export const outcomes = { works:'Działa', partial:'Działa częściowo', fails:'Nie działa' };
