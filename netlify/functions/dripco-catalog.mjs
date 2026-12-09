/* Dripco clothing catalog for the Create a Fighter page.
   Reads the live store (souljaboydripco.com) so new tops and bottoms show up on their own.
   GET /.netlify/functions/dripco-catalog            -> { tops:[...], bottoms:[...] }
   GET /.netlify/functions/dripco-catalog?p=<handle> -> { colors:[...], sizes:[...] }   */
const STORE = 'https://souljaboydripco.com';
const UA = { 'user-agent': 'Mozilla/5.0 (DripcoFighters catalog)', accept: 'text/html' };

const BOTTOM = /pant|jogger|short|sweatpant|legging|skirt|trouser|trunks|\bbottoms?\b/i;
const TOP = /\btee\b|t-shirt|shirt|hoodie|sweatshirt|crewneck|tank|crop top|jacket|windbreaker|wind breaker|bomber|jersey|long sleeve|polo|sports bra|\btop\b|\bzip\b/i;
const SKIP = /bikini|swimsuit|dress|bundle/i;
const SIZE = /^(\d?X{0,3}[SL]|M|XX?L|\d?XL|One size|OS|\d+(\.\d)?)$/i;

const dec = s => s.replace(/&amp;/g, '&').replace(/&#39;|&#x27;|&rsquo;|’/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
function clean(t){
  let n = t.replace(/\btik ?tok\b/ig, '').replace(/\bby DRIPCO\b/i, '').replace(/^(SOULJA ?BOY ?DRIP ?CO\.?|SOULJABOYDRIPCO|SOULJABOY DRIPCO|DRIP ?CO\.?|DRIPCO)\s+(?=\S)/i, '').replace(/\s+/g, ' ').trim();
  if(n.length < 3) n = t.trim();
  if(n === n.toUpperCase()) n = n.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\bDripco\b/g, 'DRIPCO').replace(/\bDrip\b/g, 'DRIP');
  return n;
}
function topCat(t){
  if(/women|womans|womens|ladies|crop|baby tee|sports bra/i.test(t)) return 'women';
  if(/jacket|windbreaker|wind breaker|bomber/i.test(t)) return 'outer';
  if(/hoodie|sweatshirt|crewneck|\bzip\b/i.test(t)) return 'hoodie';
  if(/tank/i.test(t)) return 'tank';
  return 'tee';
}
function bottomCat(t){
  if(/women|womans|womens|ladies|legging|skirt/i.test(t)) return 'women';
  if(/short|trunks/i.test(t)) return 'shorts';
  return 'pants';
}
async function page(n){
  const r = await fetch(`${STORE}/en-usd/collections/all/${n}`, { headers: UA });
  if(!r.ok) return [];
  const html = await r.text(), out = [];
  for(const m of html.matchAll(/<div class="product-tile"[\s\S]*?<\/a>/g)){
    const b = m[0];
    const href = (b.match(/href="[^"]*\/products\/([a-z0-9-]+)"/i) || [])[1];
    const img = (b.match(/<img\s+src="(https:\/\/imgproxy\.fourthwall\.dev\/[^"]+)"/) || [])[1];
    const title = dec((b.match(/<h2 class="tile__heading">([\s\S]*?)<\/h2>/) || [])[1] || '');
    const price = parseFloat(((b.match(/tile__price[^>]*>\s*\$?([\d.,]+)/) || [])[1] || '0').replace(/,/g, ''));
    const sold = /data-product-available="false"/.test(b);
    if(href && title) out.push({ id: href, title, img, price, sold });
  }
  return out;
}
async function catalog(){
  const all = [];
  for(let start = 1; start <= 40; start += 8){   /* 8 pages at a time until a page comes back empty */
    const batch = await Promise.all(Array.from({ length: 8 }, (_, i) => page(start + i)));
    let empty = false; for(const b of batch){ if(!b.length) empty = true; all.push(...b); }
    if(empty) break;
  }
  const order = all.map(p => p.id), byStore = (a, b) => order.indexOf(a.id) - order.indexOf(b.id);
  const seen = new Set(), names = new Set(), tops = [], bottoms = [];
  for(const p of [...all].sort((a, b) => /tik ?tok/i.test(a.title) - /tik ?tok/i.test(b.title))){   /* the store lists TikTok copies too: keep one */
    const key = p.title.replace(/\btik ?tok\b/ig, '').replace(/\s+/g, ' ').trim().toLowerCase();
    let name = clean(p.title); if(names.has(name.toLowerCase())) name = clean(p.title.replace(/^SOULJA ?BOY ?DRIP ?CO\s+|^SOULJABOYDRIPCO\s+/i, 'Soulja '));
    if(seen.has(p.id) || seen.has(key) || p.sold || SKIP.test(p.title)) continue;
    const item = { id: p.id, name, price: p.price, img: p.img };
    if(BOTTOM.test(p.title)){ item.cat = bottomCat(p.title); bottoms.push(item); }
    else if(TOP.test(p.title)){ item.cat = topCat(p.title); tops.push(item); }
    else continue;
    seen.add(p.id); seen.add(key); names.add(name.toLowerCase());
  }
  return { tops: tops.sort(byStore), bottoms: bottoms.sort(byStore), updated: new Date().toISOString() };
}
async function product(handle){
  const r = await fetch(`${STORE}/en-usd/products/${handle}`, { headers: UA });
  if(!r.ok) return null;
  const html = await r.text(), vals = [];
  for(const m of html.matchAll(/<option[^>]*value="([^"]*)"[^>]*>|<input[^>]*type="radio"[^>]*value="([^"]*)"|<input[^>]*value="([^"]*)"[^>]*type="radio"/g)){
    const v = dec(m[1] || m[2] || m[3] || ''); if(v && !/^\d+$/.test(v) && !/select|more/i.test(v)) vals.push(v);
  }
  const u = [...new Set(vals)];
  return { colors: u.filter(v => !SIZE.test(v)), sizes: u.filter(v => SIZE.test(v)) };
}
const json = (body, status = 200, cdn = 3600) => new Response(JSON.stringify(body), { status, headers: {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'public, max-age=300',
  'netlify-cdn-cache-control': `public, durable, s-maxage=${cdn}, stale-while-revalidate=86400`
}});
export default async req => {
  const p = new URL(req.url).searchParams.get('p');
  try{
    if(p){
      if(!/^[a-z0-9-]{1,120}$/.test(p)) return json({ error: 'bad product' }, 400, 60);
      const d = await product(p); return d ? json(d) : json({ error: 'not found' }, 404, 300);
    }
    const c = await catalog();
    if(!c.tops.length) return json({ error: 'store unavailable' }, 502, 60);
    return json(c);
  }catch(e){ return json({ error: 'store unavailable' }, 502, 60); }
};
