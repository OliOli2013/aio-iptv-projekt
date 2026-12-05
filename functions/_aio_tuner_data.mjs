export const fail = (status, message) => Object.assign(new Error(message), { status });

export function shortText(value, max) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max)
    : '';
}

export async function tunerRequest(request, maxBytes = 8192) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    throw fail(403, 'Otwórz formularz bezpośrednio na stronie AIO.');
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
    throw fail(400, 'Oczekiwano danych JSON.');
  }
  if (Number(request.headers.get('content-length')) > maxBytes) throw fail(413, 'Dane formularza są za długie.');
  const reader = request.body?.getReader();
  if (!reader) throw fail(400, 'Brak danych formularza.');
  let bytes = 0;
  const decoder = new TextDecoder();
  let content = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      throw fail(413, 'Dane formularza są za długie.');
    }
    content += decoder.decode(value, { stream:true });
  }
  let body;
  try { body = JSON.parse(content + decoder.decode()); }
  catch { throw fail(400, 'Nieprawidłowy JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail(400, 'Oczekiwano danych formularza.');
  return body;
}
