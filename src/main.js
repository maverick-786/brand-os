import { onAuthStateChanged } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './firebase.js';

const WORKFLOWS = {
  launch: {
    label: '0-to-1 Full Brand Launch',
    chain: [
      ['research-pipeline', 'competitor-intel', '01-research/competitor-dossier.md', 'Deconstruct top 5 competitors & whitespace'],
      ['marketing-pipeline', 'brand-setup', '02-brand/positioning-and-offer.md', 'Lock positioning, ICP personas & flagship offer'],
      ['writing-pipeline', 'brand-voice', '03-copy/voice-and-launch-copy.md', 'Codify brand voice & humanize launch copy'],
      ['website-design-pipeline', 'landing', '04-assets/website-brief.md', 'Design anti-slop landing page & tokens'],
      ['graphics-pipeline', 'brand-kit', '04-assets/brand-kit-spec.md', 'Create brand marks, carousels & web OG kit'],
      ['video-pipeline', 'shorts', '04-assets/launch-reel-plan.md', 'Script, voiceover & edit 9:16 launch Reels'],
      ['animation-pipeline', 'web-ui', '04-assets/motion-spec.md', 'Add 60fps GSAP/Lottie UI & motion polish'],
      ['social-media-pipeline', 'multi-platform', '05-distribution/launch-calendar.md', 'Schedule IG, LinkedIn, X & WhatsApp rollout'],
      ['seo-pipeline', 'local-gbp', '07-gbp/gbp-and-seo-plan.md', 'Verify Google Business Profile, Maps & GEO/AEO'],
      ['ads-pipeline', 'paid-social', '06-ads/launch-ad-angles.md', 'Build static + 15s UGC Meta ads & policy QA'],
      ['n8n-pipeline', 'content-ops', '05-distribution/n8n-ops-checklist.md', 'Wire Airtable auto-publishing & KPI reporting'],
    ],
  },
  'weekly-content': {
    label: 'Weekly Organic Content Sprint',
    chain: [
      ['research-pipeline', 'audience-trends', '01-research/weekly-outliers.md', 'Mine 10 outlier posts & audience pain points'],
      ['writing-pipeline', 'social-copy', '03-copy/weekly-posts-humanized.md', 'Draft & humanize IG, LinkedIn & Reels hooks'],
      ['graphics-pipeline', 'social-carousels', '04-assets/weekly-carousels.md', 'Produce 4:5 carousels, thumbnails & diagrams'],
      ['video-pipeline', 'shorts', '04-assets/weekly-reels.md', 'Edit 9:16 Shorts/Reels with word-level captions'],
      ['social-media-pipeline', 'multi-platform', '05-distribution/weekly-schedule.md', 'Adapt natively across IG, LinkedIn, X & WA'],
      ['seo-pipeline', 'youtube-social-seo', '05-distribution/hashtags-and-search.md', 'Optimize hashtags, YouTube titles & search terms'],
      ['n8n-pipeline', 'content-ops', '05-distribution/auto-publish-check.md', 'Sync Airtable statuses & schedule publishing'],
    ],
  },
  'paid-ads': {
    label: 'Paid Social & UGC 15s Ad Sprint',
    chain: [
      ['research-pipeline', 'competitor-intel', '01-research/ad-library-teardown.md', 'Teardown longest-running Meta/TikTok ads'],
      ['writing-pipeline', 'scripts-hooks', '03-copy/ad-hooks-and-scripts.md', 'Write 5 testable ad angles & 15s UGC scripts'],
      ['graphics-pipeline', 'ai-product-shots', '04-assets/static-ad-variants.md', 'Generate Flux/Fal product shots & static ads'],
      ['video-pipeline', 'shorts', '04-assets/ugc-15s-edits.md', 'Assemble & caption 9:16 / 4:5 UGC video ads'],
      ['ads-pipeline', 'ugc-video-ads', '06-ads/campaign-and-policy-qa.md', 'Run Meta policy check, UTMs & ad-set build'],
      ['n8n-pipeline', 'social-reporting', '06-ads/roas-reporting-loop.md', 'Automate daily spend & ROAS kill/scale alerts'],
    ],
  },
  'local-gbp': {
    label: 'Local Business & GBP Growth',
    chain: [
      ['seo-pipeline', 'local-gbp', '07-gbp/gbp-audit-and-setup.md', 'Audit GBP categories, NAP, Maps & local keywords'],
      ['graphics-pipeline', 'social-carousels', '04-assets/gbp-photos-and-offers.md', 'Create geo-tagged branded photos & offer cards'],
      ['writing-pipeline', 'social-copy', '07-gbp/weekly-posts-and-review-replies.md', 'Draft weekly Google Posts & review reply bank'],
      ['social-media-pipeline', 'instagram', '05-distribution/local-social-crosspost.md', 'Crosspost local offers to IG & WhatsApp Business'],
      ['n8n-pipeline', 'social-reporting', '07-gbp/monthly-gbp-report.md', 'Log monthly GBP search keywords, calls & reviews'],
    ],
  },
};

const $ = (id) => document.getElementById(id);
const slugify = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-brand';

let currentDocId = null;
let savedBrands = [];
let unsubBrands = null;

function showAuthBanner(html) {
  const b = $('auth-banner');
  b.innerHTML = html;
  b.style.display = 'block';
}
function hideAuthBanner() {
  $('auth-banner').style.display = 'none';
}

async function handleGoogleSignIn() {
  hideAuthBanner();
  const standaloneUrl = new URL(window.location.href);
  try {
    return await signInWithGoogle();
  } catch (err) {
    const code = err?.code || '';
    if (
      window.self !== window.top ||
      ['auth/popup-blocked', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/unauthorized-domain'].includes(code)
    ) {
      showAuthBanner(
        `Sign-in popup could not complete (${code || 'embedded preview'}). ` +
        `<a href="${standaloneUrl.toString()}" target="_blank" rel="noopener noreferrer" style="color:inherit;font-weight:700;text-decoration:underline">Open in Browser to Sign In</a>`
      );
    } else {
      showAuthBanner(`Sign-in error: ${err?.message || String(err)}`);
    }
    return null;
  }
}

// Accessible validation sync (:user-invalid -> aria-invalid + aria-describedby + live region)
const announcer = $('sr-announcer');
let announceTimer;
const linkError = (el, shown) => {
  const errorId = el.dataset.error;
  if (!errorId) return;
  const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== errorId);
  if (shown) ids.push(errorId);
  if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
  else el.removeAttribute('aria-describedby');
};
const syncAria = (el, announce = false) => {
  if (!el?.matches?.('input, select, textarea')) return;
  const invalid = el.matches(':user-invalid');
  el.setAttribute('aria-invalid', invalid ? 'true' : 'false');
  linkError(el, invalid);
  if (invalid && announce && el.dataset.error) {
    const errEl = document.getElementById(el.dataset.error);
    if (errEl) {
      clearTimeout(announceTimer);
      announceTimer = setTimeout(() => { announcer.textContent = errEl.textContent.trim(); }, 350);
    }
  }
};
document.querySelectorAll('#intake-form input, #intake-form select').forEach((el) => syncAria(el));
document.addEventListener('blur', (e) => syncAria(e.target, true), true);
document.addEventListener('input', (e) => { if (e.target.hasAttribute?.('aria-invalid')) syncAria(e.target); });

// Accessible Tabs
const tabs = [...document.querySelectorAll('[role="tab"]')];
const panels = tabs.map((t) => document.querySelector(`[aria-labelledby="${t.id}"]`));
const selectTab = (targetTab, moveFocus = false) => {
  tabs.forEach((tab, i) => {
    const active = tab === targetTab;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    if (active) panels[i].removeAttribute('hidden');
    else panels[i].setAttribute('hidden', 'until-found');
  });
  targetTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (moveFocus) targetTab.focus();
};
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (e) => {
    const map = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 };
    if (e.key in map) { e.preventDefault(); selectTab(tabs[map[e.key]], true); }
  });
  panels[i].addEventListener('beforematch', () => selectTab(tab));
});

document.querySelectorAll('.tone-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    btn.setAttribute('aria-pressed', btn.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    render();
  });
});

$('gbpEnabled').addEventListener('change', () => {
  $('gbp-fields').style.display = $('gbpEnabled').checked ? 'grid' : 'none';
  render();
});

function getFormRecord() {
  const brandName = $('brandName').value.trim();
  const tones = [...document.querySelectorAll('.tone-chip[aria-pressed="true"]')].map((b) => b.dataset.tone);
  return {
    brandName: brandName || 'Untitled Brand',
    slug: slugify(brandName || 'my-brand'),
    niche: $('niche').value.trim() || 'Brand / Business',
    region: $('region').value.trim() || 'India',
    oneLiner: $('oneLiner').value.trim() || `${brandName || 'Brand'} positioning statement`,
    coreOffer: $('coreOffer').value.trim(),
    workflow: $('workflow').value,
    tones: tones.length ? tones.slice(0, 8) : ['direct', 'warm'],
    primaryHex: $('primaryHex').value,
    accentHex: $('accentHex').value,
    persona: $('persona').value.trim(),
    northStar: $('northStar').value.trim(),
    painPoints: $('painPoints').value.trim(),
    websiteUrl: $('websiteUrl').value.trim(),
    instagram: $('instagram').value.trim(),
    linkedin: $('linkedin').value.trim(),
    whatsapp: $('whatsapp').value.trim(),
    gbpEnabled: $('gbpEnabled').checked,
    gbpCategory: $('gbpCategory').value.trim(),
    gbpPostDay: $('gbpPostDay').value,
  };
}

function loadRecordIntoForm(rec, docId = null) {
  currentDocId = docId;
  $('brandName').value = rec.brandName || '';
  $('niche').value = rec.niche || '';
  $('region').value = rec.region || '';
  $('oneLiner').value = rec.oneLiner || '';
  $('coreOffer').value = rec.coreOffer || '';
  $('workflow').value = rec.workflow || 'launch';
  $('primaryHex').value = rec.primaryHex || '#1C1917';
  $('accentHex').value = rec.accentHex || '#C2410C';
  $('persona').value = rec.persona || '';
  $('northStar').value = rec.northStar || '';
  $('painPoints').value = rec.painPoints || '';
  $('websiteUrl').value = rec.websiteUrl || '';
  $('instagram').value = rec.instagram || '';
  $('linkedin').value = rec.linkedin || '';
  $('whatsapp').value = rec.whatsapp || '';
  $('gbpEnabled').checked = rec.gbpEnabled !== false;
  $('gbp-fields').style.display = $('gbpEnabled').checked ? 'grid' : 'none';
  $('gbpCategory').value = rec.gbpCategory || '';
  $('gbpPostDay').value = rec.gbpPostDay || 'Tuesday';
  const toneSet = new Set(rec.tones || ['direct', 'warm']);
  document.querySelectorAll('.tone-chip').forEach((btn) => {
    btn.setAttribute('aria-pressed', toneSet.has(btn.dataset.tone) ? 'true' : 'false');
  });
  $('btn-delete').style.display = currentDocId ? 'inline-flex' : 'none';
  $('btn-save').textContent = currentDocId ? 'Update Brand Profile' : 'Save Brand Profile';
  renderSavedBrands();
  render();
}

function getBrandContextJson(rec) {
  const pains = (rec.painPoints || '').split(',').map((s) => s.trim()).filter(Boolean);
  return {
    schema_version: '1.0.0',
    brand_name: rec.brandName,
    slug: rec.slug,
    niche: rec.niche,
    region: rec.region,
    primary_language: 'en',
    identity: {
      one_liner: rec.oneLiner,
      core_offer: rec.coreOffer || 'Flagship offer / lead magnet',
      brand_voice: {
        tone: rec.tones,
        banned_ai_cliches: ['delve', 'tapestry', 'game-changer', 'revolutionize', 'unlock the power of'],
        reading_level: 'conversational, active voice, short paragraphs',
      },
      visual_tokens: {
        primary_hex: rec.primaryHex,
        accent_hex: rec.accentHex,
        background_hex: '#FAF8F5',
      },
    },
    audience_personas: [{
      name: rec.persona || 'Primary Buyer Persona',
      pain_points: pains.length ? pains : ['Generic alternatives', 'Lack of trust/proof'],
    }],
    channels: {
      website_url: rec.websiteUrl || 'https://example.com',
      instagram: rec.instagram || '@handle',
      linkedin: rec.linkedin || 'linkedin.com/company/handle',
      whatsapp_business: rec.whatsapp || '+91-XXXXXXXXXX',
      google_business_profile: {
        enabled: rec.gbpEnabled,
        primary_category: rec.gbpCategory || rec.niche,
        service_area: rec.region,
        weekly_post_day: rec.gbpPostDay,
        review_reply_sla_hours: 24,
      },
    },
    kpis: {
      north_star_metric: rec.northStar || 'Qualified Leads / Bookings per Week',
      target_hook_hold_rate_pct: 35,
      target_roas: 3.0,
      target_gbp_rating: 4.8,
    },
  };
}

function buildCalendarRows(ctx) {
  return [
    ['POST-001', 'Instagram', 'Carousel (4:5)', `Why ${ctx.niche} in ${ctx.region} feels generic — and how ${ctx.brand_name} fixes it`, 'graphics + writing', 'Draft'],
    ['POST-002', 'LinkedIn', 'Founder Post + Diagram', `Behind the scenes: how we built ${ctx.brand_name}'s core offer`, 'writing + graphics', 'Draft'],
    ['POST-003', 'IG / YT Shorts', 'Reel (9:16 30s)', `15-second proof: ${ctx.identity.core_offer}`, 'video + animation', 'Draft'],
    ['POST-004', 'Google Business Profile', `Weekly Offer (${ctx.channels.google_business_profile.weekly_post_day})`, `New in ${ctx.region}: ${ctx.identity.core_offer}`, 'seo (local-gbp)', 'Draft'],
    ['POST-005', 'Meta Ads', 'UGC 15s Video Ad', `Stop settling for ${ctx.audience_personas[0].pain_points[0]}`, 'ads + video', 'Draft'],
    ['POST-006', 'WhatsApp Business', 'Broadcast Card', `VIP local drop from ${ctx.brand_name} — reply YES`, 'social + graphics', 'Draft'],
  ];
}

function renderSavedBrands() {
  const list = $('saved-list');
  if (!auth.currentUser) {
    list.innerHTML = '<span class="muted">Sign in with Google or click Save Brand Profile to store and switch between brands.</span>';
    return;
  }
  if (!savedBrands.length) {
    list.innerHTML = '<span class="muted">No saved brands yet — fill out the form and click Save Brand Profile.</span>';
    return;
  }
  list.innerHTML = '';
  for (const item of savedBrands) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'saved-chip';
    btn.dataset.active = String(item.id === currentDocId);
    btn.textContent = `${item.brandName} (${item.workflow})`;
    btn.addEventListener('click', () => {
      loadRecordIntoForm(item, item.id);
      $('form-status').textContent = `Loaded "${item.brandName}".`;
    });
    list.append(btn);
  }
}

function render() {
  const rec = getFormRecord();
  const ctx = getBrandContextJson(rec);
  const wf = WORKFLOWS[rec.workflow] || WORKFLOWS.launch;

  $('primaryHex-val').textContent = rec.primaryHex.toUpperCase();
  $('accentHex-val').textContent = rec.accentHex.toUpperCase();

  const tracked = ['brandName', 'niche', 'region', 'oneLiner', 'coreOffer', 'persona', 'instagram', 'gbpCategory'];
  const filled = tracked.filter((id) => $(id).value.trim().length > 0).length;
  $('completion-badge').textContent = `${Math.round((filled / tracked.length) * 100)}% ready`;

  const initials = rec.brandName.split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || 'BO';
  $('swatch-badge').textContent = initials;
  $('swatch-badge').style.background = rec.primaryHex;
  $('swatch-badge').style.borderColor = rec.accentHex;
  $('preview-title').textContent = rec.brandName;
  $('preview-sub').textContent = `${rec.niche} · ${rec.region} · Voice: ${rec.tones.join(', ')}`;
  $('preview-pill-wf').textContent = `${rec.workflow} · ${wf.chain.length} pipelines`;

  $('chain-list').innerHTML = wf.chain.map(([repo, track, handoff, desc], idx) => `
    <li class="chain-item">
      <div style="display:flex;align-items:flex-start;gap:0.65rem;min-width:0">
        <span class="step-num">${idx + 1}</span>
        <div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.4rem">
            <code>${repo}</code>
            <span class="badge">--type ${track}</span>
          </div>
          <div class="muted" style="margin-top:0.2rem">${desc}</div>
        </div>
      </div>
      <code style="color:var(--muted)">brands/${ctx.slug}/${handoff}</code>
    </li>
  `).join('');

  $('json-output').textContent = JSON.stringify(ctx, null, 2);

  const rows = buildCalendarRows(ctx);
  $('calendar-body').innerHTML = rows.map((r) => `
    <tr>
      <td><code>${r[0]}</code></td>
      <td style="font-weight:600;white-space:nowrap">${r[1]}</td>
      <td style="white-space:nowrap">${r[2]}</td>
      <td>${r[3]}</td>
      <td><code>${r[4]}</code></td>
      <td><span class="badge">${r[5]}</span></td>
    </tr>
  `).join('');

  $('cli-output').textContent = [
    `# 1. Initialize workspace in maverick-786/brand-os`,
    `python3 scripts/brand_os.py init --brand "${ctx.brand_name}" --niche "${ctx.niche}" --region "${ctx.region}"`,
    ``,
    `# 2. Generate chained ${wf.label} runbook (${wf.chain.length} pipelines)`,
    `python3 scripts/brand_os.py run --brand ${ctx.slug} --workflow ${rec.workflow}`,
    ``,
    `# 3. Verify portfolio health & SHA-256 skill lockfiles`,
    `python3 scripts/brand_os.py dashboard`,
  ].join('\n');
}

// Auth state & scoped Firestore listener
onAuthStateChanged(auth, (user) => {
  if (unsubBrands) {
    unsubBrands();
    unsubBrands = null;
  }
  const authArea = $('auth-area');
  if (!user) {
    savedBrands = [];
    currentDocId = null;
    $('btn-delete').style.display = 'none';
    $('btn-save').textContent = 'Save Brand Profile';
    authArea.innerHTML = '<button id="btn-signin" type="button" class="btn btn-primary btn-sm">Sign in with Google</button>';
    $('btn-signin').addEventListener('click', handleGoogleSignIn);
    renderSavedBrands();
    return;
  }
  authArea.innerHTML = `
    <span class="muted">${user.displayName || user.email}</span>
    <button id="btn-signout" type="button" class="btn btn-sm">Sign out</button>
  `;
  $('btn-signout').addEventListener('click', signOutUser);

  const q = query(collection(db, 'brands'), where('ownerId', '==', user.uid));
  unsubBrands = onSnapshot(
    q,
    (snap) => {
      savedBrands = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderSavedBrands();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'brands');
      } catch (e) {
        showAuthBanner(`Could not load saved brands: ${err.message}`);
      }
    }
  );
});

// Save / Update Brand Profile (deferred sign-in if unauthenticated)
$('intake-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!form.checkValidity()) {
    const firstBad = form.querySelector(':invalid');
    form.querySelectorAll('input, select').forEach((el) => syncAria(el));
    if (firstBad) firstBad.focus();
    $('form-status').textContent = 'Please fix the highlighted required fields above.';
    return;
  }

  let user = auth.currentUser;
  if (!user) {
    $('form-status').textContent = 'Signing in with Google to save...';
    user = await handleGoogleSignIn();
    if (!user) return;
  }

  const rec = getFormRecord();
  try {
    if (currentDocId) {
      const ref = doc(db, 'brands', currentDocId);
      await updateDoc(ref, {
        ...rec,
        ownerId: user.uid,
        updatedAt: serverTimestamp(),
      });
      $('form-status').textContent = `Updated "${rec.brandName}".`;
    } else {
      const docRef = await addDoc(collection(db, 'brands'), {
        ...rec,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      currentDocId = docRef.id;
      $('btn-delete').style.display = 'inline-flex';
      $('btn-save').textContent = 'Update Brand Profile';
      $('form-status').textContent = `Saved "${rec.brandName}" to your account.`;
    }
  } catch (err) {
    try {
      handleFirestoreError(err, currentDocId ? OperationType.UPDATE : OperationType.CREATE, currentDocId ? `brands/${currentDocId}` : 'brands');
    } catch {
      showAuthBanner(`Save failed: ${err.message}`);
    }
  }
});

$('btn-delete').addEventListener('click', async () => {
  if (!currentDocId || !auth.currentUser) return;
  try {
    await deleteDoc(doc(db, 'brands', currentDocId));
    currentDocId = null;
    $('intake-form').reset();
    $('btn-delete').style.display = 'none';
    $('btn-save').textContent = 'Save Brand Profile';
    $('form-status').textContent = 'Deleted saved brand profile.';
    render();
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.DELETE, `brands/${currentDocId}`);
    } catch {
      showAuthBanner(`Delete failed: ${err.message}`);
    }
  }
});

function downloadFile(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function copyText(text, btn, doneLabel) {
  const prev = btn.textContent;
  try { await navigator.clipboard.writeText(text); } catch {}
  btn.textContent = doneLabel;
  setTimeout(() => { btn.textContent = prev; }, 1600);
}

$('btn-copy-prompt').addEventListener('click', (e) => {
  const rec = getFormRecord();
  const ctx = getBrandContextJson(rec);
  const prompt = `Use brand-os-orchestrator to run the "${rec.workflow}" workflow for "${ctx.brand_name}" (${ctx.niche}, ${ctx.region}).\n\nBrand Context JSON:\n\`\`\`json\n${JSON.stringify(ctx, null, 2)}\n\`\`\`\nExecute Stage 1 first, pause at its exit gate for review, and enforce all banned AI cliches.`;
  copyText(prompt, e.currentTarget, 'Copied Master Prompt');
});
$('btn-copy-json').addEventListener('click', (e) => copyText($('json-output').textContent, e.currentTarget, 'Copied JSON'));
$('btn-copy-cli').addEventListener('click', (e) => copyText($('cli-output').textContent, e.currentTarget, 'Copied Commands'));
$('btn-dl-json').addEventListener('click', () => {
  const ctx = getBrandContextJson(getFormRecord());
  downloadFile(`${ctx.slug}-brand-context.json`, JSON.stringify(ctx, null, 2), 'application/json');
});
$('btn-dl-csv').addEventListener('click', () => {
  const ctx = getBrandContextJson(getFormRecord());
  const header = 'Post_ID,Platform,Format,Hook_Angle,Pipeline_Owner,Status';
  const lines = buildCalendarRows(ctx).map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','));
  downloadFile(`${ctx.slug}-content-calendar.csv`, [header, ...lines].join('\n'), 'text/csv');
});
$('btn-dl-n8n').addEventListener('click', () => {
  const ctx = getBrandContextJson(getFormRecord());
  const flow = {
    name: `${ctx.brand_name} — Brand OS Content Ops`,
    nodes: [
      { id: 'trigger', name: 'Schedule Trigger (Every 4h)', type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1.2, position: [220, 300], parameters: { rule: { interval: [{ field: 'hours', hoursInterval: 4 }] } } },
      { id: 'airtable', name: `Fetch Scheduled Posts (${ctx.slug})`, type: 'n8n-nodes-base.airtable', typeVersion: 2.1, position: [480, 300], parameters: { operation: 'search', filterByFormula: "{Status}='Scheduled'" } },
      { id: 'switch', name: 'Route by Platform (IG / LI / GBP / WA)', type: 'n8n-nodes-base.switch', typeVersion: 3.2, position: [740, 300], parameters: {} },
      { id: 'publish', name: 'Publish Webhook', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: [1020, 300], parameters: { method: 'POST', url: 'https://api.example.com/publish' } },
      { id: 'update', name: 'Mark Published in Airtable', type: 'n8n-nodes-base.airtable', typeVersion: 2.1, position: [1280, 300], parameters: { operation: 'update' } },
    ],
    settings: { executionOrder: 'v1' },
  };
  downloadFile(`${ctx.slug}-n8n-content-ops.json`, JSON.stringify(flow, null, 2), 'application/json');
});

$('btn-sample').addEventListener('click', () => {
  loadRecordIntoForm({
    brandName: 'Kora Brew Coffee',
    niche: 'Specialty Coffee Roaster & Cafe',
    region: 'Bengaluru, India',
    oneLiner: 'Single-estate Chikmagalur pour-overs roasted fresh every morning in Indiranagar.',
    coreOffer: 'First Tasting Flight 50% Off + Free Fresh-Grind Weekly Subscription',
    workflow: 'launch',
    tones: ['direct', 'warm', 'evidence-backed'],
    primaryHex: '#1C1917',
    accentHex: '#C2410C',
    persona: 'Founders, designers & remote builders (24–40)',
    northStar: '60 walk-in flights & 25 bean subscriptions/week',
    painPoints: 'Burnt chain coffee, noisy cafes with weak Wi-Fi, stale supermarket beans',
    websiteUrl: 'https://korabrew.in',
    instagram: '@korabrew.blr',
    linkedin: 'linkedin.com/company/korabrew',
    whatsapp: '+91-98450-12345',
    gbpEnabled: true,
    gbpCategory: 'Specialty Coffee Shop & Roaster',
    gbpPostDay: 'Tuesday',
  }, null);
  $('form-status').textContent = 'Loaded sample brand: Kora Brew Coffee.';
});

$('btn-new').addEventListener('click', () => {
  currentDocId = null;
  $('intake-form').reset();
  $('gbp-fields').style.display = 'grid';
  $('btn-delete').style.display = 'none';
  $('btn-save').textContent = 'Save Brand Profile';
  $('form-status').textContent = 'Started a fresh brand intake.';
  renderSavedBrands();
  render();
});

$('intake-form').addEventListener('input', render);
$('intake-form').addEventListener('change', render);
render();
