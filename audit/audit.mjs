// Read-only audit of every ad account reachable by each token. No writes to Meta.
const V = 'https://graph.facebook.com/v27.0';
const toks = Object.entries(process.env).filter(([k, v]) => k.startsWith('META_TOKEN') && v);
async function all(url) {
  const out = [];
  while (url) {
    const r = await fetch(url); const j = await r.json();
    if (j.error) throw new Error(j.error.message);
    out.push(...(j.data || [])); url = j.paging?.next;
  }
  return out;
}
const result = { generated: new Date().toISOString(), tokens: [] };
const seen = new Set();
for (const [name, t] of toks) {
  const T = { name, accounts: [] };
  try {
    const accs = await all(`${V}/me/adaccounts?fields=account_id,name,account_status,disable_reason,currency,amount_spent&limit=100&access_token=${t}`);
    const KNOWN = ['1042412950674807','1841318830247691','4148886741910953','4686832134861951','40470163599298082'];
    for (const id of KNOWN) if (!accs.some(a => a.account_id === id)) {
      const r = await (await fetch(`${V}/act_${id}?fields=account_id,name,account_status,disable_reason,currency,amount_spent&access_token=${t}`)).json();
      if (!r.error) accs.push(r);
    }
    for (const a of accs) {
      if (seen.has(a.account_id)) { T.accounts.push({ account_id: a.account_id, dup: true }); continue; }
      seen.add(a.account_id);
      const A = { ...a };
      try {
        A.campaigns = await all(`${V}/act_${a.account_id}/campaigns?fields=name,effective_status,created_time&limit=200&access_token=${t}`);
        A.ads = await all(`${V}/act_${a.account_id}/ads?fields=name,effective_status,campaign{name},creative{title,body,object_url,link_url,thumbnail_url},created_time&limit=200&access_token=${t}`);
        A.insights = await all(`${V}/act_${a.account_id}/insights?level=ad&date_preset=last_7d&fields=campaign_name,ad_name,ad_id,spend,impressions,clicks,actions&limit=500&access_token=${t}`);
        A.daily = await all(`${V}/act_${a.account_id}/insights?date_preset=last_7d&time_increment=1&fields=spend,impressions&limit=50&access_token=${t}`);
      } catch (e) { A.error = e.message; }
      T.accounts.push(A);
    }
  } catch (e) { T.error = e.message; }
  result.tokens.push(T);
}
const s = JSON.stringify(result, null, 1).replace(/access_token=[^&"]+/g, 'access_token=***');
(await import('fs')).writeFileSync('audit/out.json', s);
console.log('accounts:', seen.size);
