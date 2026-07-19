import UAParser from 'ua-parser-js';

const TECHNICAL_AGENT = /curl|wget|postman|okhttp|dart|python|java|go-http-client|libwww|axios|node-fetch|powershell/i;

export function parseClient(userAgent = '') {
  const value = String(userAgent).slice(0, 500);
  if (!value) return { type: 'unknown', browser: '', os: '', model: '' };
  if (TECHNICAL_AGENT.test(value)) return { type: 'technical', browser: '', os: '', model: '' };

  const result = new UAParser(value).getResult();
  let type = result.device.type || '';
  if (!type && /ipad|tablet/i.test(value)) type = 'tablet';
  else if (!type && /mobile|iphone|ipod/i.test(value)) type = 'mobile';
  else if (!type && /mozilla\//i.test(value)) type = 'desktop';

  return {
    type: ['mobile', 'tablet', 'desktop'].includes(type) ? type : 'unknown',
    browser: result.browser.name || '',
    os: result.os.name || '',
    model: [result.device.vendor, result.device.model].filter(Boolean).join(' ')
  };
}
