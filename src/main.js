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
import stylesCatalog from '../templates/reel-styles-catalog.json';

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

const FRIENDLY_TITLES = {
  'research-pipeline:competitor-intel': 'Competitor Research',
  'research-pipeline:audience-trends': 'Trending Topic Ideas',
  'marketing-pipeline:brand-setup': 'Brand Story & Offer',
  'writing-pipeline:brand-voice': 'Brand Voice & Launch Copy',
  'writing-pipeline:social-copy': 'Ready-to-Post Captions',
  'writing-pipeline:scripts-hooks': 'Ad Hooks & 15s Scripts',
  'website-design-pipeline:landing': 'Website Layout & Brief',
  'graphics-pipeline:brand-kit': 'Logo, Colors & Brand Kit',
  'graphics-pipeline:social-carousels': 'Carousel & Graphic Ideas',
  'graphics-pipeline:ai-product-shots': 'Static Ad Visual Briefs',
  'video-pipeline:shorts': 'Short Video / Reel Plan',
  'animation-pipeline:web-ui': 'Motion & Animation Plan',
  'social-media-pipeline:multi-platform': 'Weekly Social Posting Plan',
  'social-media-pipeline:instagram': 'Instagram & WhatsApp Posts',
  'seo-pipeline:local-gbp': 'Google Business & Local SEO',
  'seo-pipeline:youtube-social-seo': 'Hashtags & Search Terms',
  'ads-pipeline:paid-social': 'Paid Ad Campaign Plan',
  'ads-pipeline:ugc-video-ads': 'Ad Safety & Launch Check',
  'n8n-pipeline:content-ops': 'Auto-Posting Checklist',
  'n8n-pipeline:social-reporting': 'Weekly Results Tracker',
};

const TONE_LABELS = {
  direct: 'Clear & Direct',
  warm: 'Warm & Friendly',
  'evidence-backed': 'Fact-Based',
  bold: 'Bold',
  witty: 'Playful',
  'editorial-luxury': 'Premium',
};

const $ = (id) => document.getElementById(id);
const slugify = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-brand';

let currentDocId = null;
let savedBrands = [];
let unsubBrands = null;

const API_KEY_STORAGE = 'brand_os_gemini_api_key';
const RUNS_STORAGE = 'brand_os_step_outputs_v1';
const MEDIA_STORAGE = 'brand_os_raw_media_v1';
const stepOutputs = {}; // key: `${slug}:${workflow}:${idx}` -> markdown string
const stepStates = {};  // key: `${slug}:${workflow}:${idx}` -> 'idle'|'running'|'done'|'error'
const stepErrors = {};  // key: `${slug}:${workflow}:${idx}` -> error message
let activePresetSlug = null;
let activeAbort = null;
let isRunningAll = false;

try {
  const cached = JSON.parse(localStorage.getItem(RUNS_STORAGE) || '{}');
  if (cached && typeof cached === 'object') {
    Object.entries(cached).forEach(([k, v]) => {
      if (typeof v === 'string' && v.trim()) {
        stepOutputs[k] = v;
        stepStates[k] = 'done';
      }
    });
  }
} catch {}
function persistStepOutputs() {
  try { localStorage.setItem(RUNS_STORAGE, JSON.stringify(stepOutputs)); } catch {}
}
function getStepKey(slug, workflow, idx) {
  return `${slug}:${workflow}:${idx}`;
}
function getRawMediaSource(slug) {
  try {
    const map = JSON.parse(localStorage.getItem(MEDIA_STORAGE) || '{}');
    return map[slug] || '';
  } catch { return ''; }
}
function setRawMediaSource(slug, val) {
  try {
    const map = JSON.parse(localStorage.getItem(MEDIA_STORAGE) || '{}');
    if (val) map[slug] = val;
    else delete map[slug];
    localStorage.setItem(MEDIA_STORAGE, JSON.stringify(map));
  } catch {}
}
const CLIPS_STORAGE = 'brand_os_media_clips_v1';
function getConnectedClips(slug) {
  try {
    const map = JSON.parse(localStorage.getItem(CLIPS_STORAGE) || '{}');
    return Array.isArray(map[slug]) ? map[slug] : [];
  } catch { return []; }
}
function setConnectedClips(slug, clips) {
  try {
    const map = JSON.parse(localStorage.getItem(CLIPS_STORAGE) || '{}');
    if (clips && clips.length) map[slug] = clips;
    else delete map[slug];
    localStorage.setItem(CLIPS_STORAGE, JSON.stringify(map));
  } catch {}
}
function formatClipSize(bytes) {
  const mb = (bytes || 0) / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round((bytes || 0) / 1024))} KB`;
}

const RF_PRESETS = {
  'nia-hyderabad': {
    brandName: 'NIA HYDERABAD',
    niche: 'Business Networking Group',
    region: 'Hyderabad, India',
    oneLiner: 'NIA - Network In Action: curated one-seat-per-category business referrals in Hyderabad.',
    coreOffer: 'Visit as our guest: www.hyderabad.networkinaction.info',
    workflow: 'weekly-content',
    tones: ['direct', 'warm', 'evidence-backed'],
    primaryHex: '#041C43',
    accentHex: '#EF7622',
    persona: 'Founders & business owners in Hyderabad',
    northStar: 'Qualified guest visits per monthly meet',
    painPoints: 'Low-ROI networking, duplicate categories in one group, stiff sales pitches',
    websiteUrl: 'https://www.hyderabad.networkinaction.info',
    instagram: '@niahyderabad',
    linkedin: 'linkedin.com/company/nia-hyderabad',
    whatsapp: '',
    gbpEnabled: true,
    gbpCategory: 'Business Networking Company',
    gbpPostDay: 'Tuesday',
    cta: 'Visit as our guest: www.hyderabad.networkinaction.info',
    neverSay: ['link in bio', 'Comment GUEST', 'chapter', 'an NIA'],
  },
  'the-weekender-edit': {
    brandName: 'The Weekender Edit',
    niche: 'Lifestyle, Events & Culture Media',
    region: 'India',
    oneLiner: 'Weekend culture, curated pop-ups, and festival stories worth leaving home for.',
    coreOffer: 'Fleastival pass drops & featured creator spotlights',
    workflow: 'launch',
    tones: ['bold', 'witty'],
    primaryHex: '#000000',
    accentHex: '#ED1C24',
    persona: 'Urban Gen-Z & millennial culture seekers (21–35)',
    northStar: 'Event RSVPs & saves per reel',
    painPoints: 'Boring weekend plans, generic event listings, cluttered promo posters',
    websiteUrl: '',
    instagram: '@theweekenderedit',
    linkedin: '',
    whatsapp: '',
    gbpEnabled: false,
    gbpCategory: 'Event Management Company',
    gbpPostDay: 'Thursday',
  },
  'tya-club': {
    brandName: 'TYA Club',
    niche: 'Community & Creator Club',
    region: 'India',
    oneLiner: 'High-energy creative community turning raw ideas into shareable culture.',
    coreOffer: 'Club membership & upcoming drop waitlist',
    workflow: 'weekly-content',
    tones: ['bold', 'direct'],
    primaryHex: '#1A1D1C',
    accentHex: '#FFC72C',
    persona: 'Young creators, builders & community regulars',
    northStar: 'Weekly active RSVPs & reel shares',
    painPoints: 'Passive online groups, forgettable promos, slow follow-through',
    websiteUrl: '',
    instagram: '@tyaclub',
    linkedin: '',
    whatsapp: '',
    gbpEnabled: false,
    gbpCategory: 'Community Club',
    gbpPostDay: 'Wednesday',
  },
  'hermes-cakes-and-more': {
    brandName: 'Hermes Cakes and More',
    niche: 'Artisan Bakery & Cafe',
    region: 'Kondapur, Hyderabad, India',
    oneLiner: 'C³ = Cakes + Coffee + Continental — baked fresh in Kondapur.',
    coreOffer: 'Cakes for every celebration + fresh coffee & continental menu',
    workflow: 'local-gbp',
    tones: ['warm', 'direct'],
    primaryHex: '#541F0F',
    accentHex: '#C9A24A',
    persona: 'Local families, office teams & celebration planners in Kondapur',
    northStar: 'Custom cake inquiries & weekend walk-ins',
    painPoints: 'Dry premade cakes, late delivery, inconsistent taste',
    websiteUrl: '',
    instagram: '@hermescakesandmore',
    linkedin: '',
    whatsapp: '',
    gbpEnabled: true,
    gbpCategory: 'Cake Shop & Bakery',
    gbpPostDay: 'Friday',
  },
  'oneness-alchemy': {
    brandName: 'Oneness Alchemy',
    niche: 'Trauma-Informed Holistic Healing & Life Coaching',
    region: 'Hyderabad, India & Global NRI',
    oneLiner: 'Psychological rigor (M.A. Psychology, Complex IFS) meets warm holistic healing — HEAL · ALIGN · MANIFEST.',
    coreOffer: 'Free 30-min intro call · 1:1 ₹2,500 / $45 · 6-pack ₹13,500 / $240 · Free 7-Day Reset Guide',
    workflow: 'launch',
    tones: ['warm', 'editorial-luxury', 'direct'],
    primaryHex: '#58406F',
    accentHex: '#D9B87E',
    persona: 'Adults (24–48), urban India & global Indian diaspora',
    northStar: 'Complimentary 30-min Calendly intro calls & WhatsApp inquiries/wk',
    painPoints: 'Childhood emotional wounds, harsh inner critic, narcissistic relationships, burnout, conscious parenting',
    websiteUrl: 'https://onenessalchemy.in',
    instagram: '@onenessalchemy',
    linkedin: '',
    whatsapp: '+91-93926-75156',
    gbpEnabled: true,
    gbpCategory: 'Life Coach / Wellness Center',
    gbpPostDay: 'Wednesday',
    rfCaptionTemplate: 'clean-lower',
    rfGradeLook: 'cinematic',
    cta: 'Book a Free 30-Min Session: calendly.com/onenessalchemy/30min',
    neverSay: ['limited time offer', 'act now', 'countdown', 'urgent', 'instant cure'],
  },
};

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
    rfAnimationStyle: $('rfAnimationStyle')?.value || 'dark-pixel-grunge',
    rfReelTemplate: $('rfReelTemplate')?.value || 'split-presenter-listicle',
    rfCaptionTemplate: $('rfCaptionTemplate')?.value || 'bold-pop',
    rfGradeLook: $('rfGradeLook')?.value || 'natural',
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
  if ($('rfAnimationStyle') && rec.rfAnimationStyle) $('rfAnimationStyle').value = rec.rfAnimationStyle;
  if ($('rfReelTemplate') && rec.rfReelTemplate) $('rfReelTemplate').value = rec.rfReelTemplate;
  if ($('rfCaptionTemplate') && rec.rfCaptionTemplate) $('rfCaptionTemplate').value = rec.rfCaptionTemplate;
  if ($('rfGradeLook') && rec.rfGradeLook) $('rfGradeLook').value = rec.rfGradeLook;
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
    reel_factory: {
      fps: 30,
      animation_style: rec.rfAnimationStyle,
      reel_template: rec.rfReelTemplate,
      caption_template: rec.rfCaptionTemplate,
      grade_look: rec.rfGradeLook,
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
  const friendlyTones = rec.tones.map((t) => TONE_LABELS[t] || t);
  $('preview-sub').textContent = `${rec.niche} · ${rec.region} · Tone: ${friendlyTones.join(', ')}`;
  const goalNames = { launch: 'Full Launch', 'weekly-content': 'Weekly Posts', 'paid-ads': 'Video Ads', 'local-gbp': 'Google Maps' };
  $('preview-pill-wf').textContent = `${goalNames[rec.workflow] || rec.workflow} · ${wf.chain.length} steps`;
  document.querySelectorAll('.goal-pill').forEach((p) => {
    p.setAttribute('aria-pressed', String(p.dataset.goal === rec.workflow));
  });

  let doneCount = 0;
  let anyOutputs = false;
  $('chain-list').innerHTML = wf.chain.map(([repo, track, handoff, desc], idx) => {
    const key = getStepKey(ctx.slug, rec.workflow, idx);
    const state = stepStates[key] || 'idle';
    const out = stepOutputs[key] || '';
    const err = stepErrors[key] || '';
    if (state === 'done') doneCount++;
    if (out) anyOutputs = true;
    const label = state === 'running' ? 'Running…' : state === 'done' ? 'Done' : state === 'error' ? 'Error' : 'Ready';
    const isLast = idx === wf.chain.length - 1;
    const nextItem = !isLast ? wf.chain[idx + 1] : null;
    const humanTitle = FRIENDLY_TITLES[`${repo}:${track}`] || repo;
    const nextTitle = nextItem ? (FRIENDLY_TITLES[`${nextItem[0]}:${nextItem[1]}`] || nextItem[0]) : '';
    return `
      <li class="chain-item">
        <div class="chain-head">
          <div style="display:flex;align-items:flex-start;gap:0.65rem;min-width:0;flex:1">
            <span class="step-num">${idx + 1}</span>
            <div style="min-width:0;flex:1">
              <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.4rem">
                <span class="step-title-human">${escapeHtml(humanTitle)}</span>
                <span class="status-pill" data-state="${state}">${label}</span>
              </div>
              <div class="muted" style="margin-top:0.15rem">${desc}</div>
              <div class="adv-only" style="margin-top:0.25rem;display:flex;flex-wrap:wrap;gap:0.35rem;align-items:center">
                <code>${repo}</code>
                <span class="badge">--type ${track}</span>
                <code style="color:var(--muted);font-size:0.7rem;overflow-wrap:anywhere">brands/${ctx.slug}/${handoff}</code>
              </div>
            </div>
          </div>
          <div class="chain-actions">
            <button type="button" class="btn btn-sm btn-primary btn-run-step" data-idx="${idx}" ${state === 'running' ? 'disabled' : ''}>${state === 'done' ? 'Redo This' : 'Create This'}</button>
            ${out ? `<button type="button" class="btn btn-sm btn-dl-step" data-idx="${idx}">Download</button>` : ''}
          </div>
        </div>
        ${err ? `<div class="muted" style="color:var(--error)">${escapeHtml(err)}</div>` : ''}
        ${out ? `
          <div class="step-output">${escapeHtml(out)}</div>
          <div class="step-next-bar">
            <span class="muted">${isLast ? 'All done! Download your complete pack below.' : `Next up: ${escapeHtml(nextTitle)}`}</span>
            ${isLast
              ? `<button type="button" class="btn btn-accent btn-sm btn-export-handoff">Download Pack →</button>`
              : `<button type="button" class="btn btn-accent btn-sm btn-next-step" data-next-idx="${idx + 1}">Next Step →</button>`}
          </div>
        ` : ''}
      </li>
    `;
  }).join('');

  $('chain-list').querySelectorAll('.btn-run-step').forEach((btn) => {
    btn.addEventListener('click', () => runStep(Number(btn.dataset.idx)));
  });
  $('chain-list').querySelectorAll('.btn-next-step').forEach((btn) => {
    btn.addEventListener('click', () => runStep(Number(btn.dataset.nextIdx)));
  });
  $('chain-list').querySelectorAll('.btn-export-handoff').forEach((btn) => {
    btn.addEventListener('click', downloadReelFactoryBundle);
  });
  $('chain-list').querySelectorAll('.btn-dl-step').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      const item = wf.chain[idx];
      const out = stepOutputs[getStepKey(ctx.slug, rec.workflow, idx)] || '';
      const fname = item[2].split('/').pop() || `step-${idx + 1}.md`;
      downloadFile(`${ctx.slug}-${fname}`, out, 'text/markdown');
    });
  });
  const clearBtn = $('btn-clear-outputs');
  if (clearBtn) clearBtn.style.display = anyOutputs ? 'inline-flex' : 'none';
  const mediaInput = $('raw-media-source');
  if (mediaInput && document.activeElement !== mediaInput) {
    mediaInput.value = getRawMediaSource(ctx.slug);
  }
  const clips = getConnectedClips(ctx.slug);
  const mediaBadge = $('media-count-badge');
  if (mediaBadge) mediaBadge.textContent = `${clips.length} connected`;
  const clearMediaBtn = $('btn-clear-media');
  if (clearMediaBtn) clearMediaBtn.style.display = (clips.length || getRawMediaSource(ctx.slug)) ? 'inline-flex' : 'none';
  const clipsListEl = $('connected-clips-list');
  if (clipsListEl) {
    if (!clips.length) {
      clipsListEl.textContent = 'No local clips connected yet — files stay private on your device (nothing is uploaded).';
    } else {
      const shown = clips.slice(0, 6).map((c) => `${escapeHtml(c.relPath || c.name)} (${escapeHtml(formatClipSize(c.size))})`).join(' · ');
      const extra = clips.length > 6 ? ` · +${clips.length - 6} more` : '';
      clipsListEl.innerHTML = `<strong>Connected:</strong> ${shown}${extra}`;
    }
  }
  document.querySelectorAll('.rf-preset').forEach((chip) => {
    chip.dataset.active = String(chip.dataset.rf === activePresetSlug);
  });
  const pct = wf.chain.length ? Math.round((doneCount / wf.chain.length) * 100) : 0;
  const fill = $('run-progress-fill');
  if (fill) fill.style.width = `${pct}%`;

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
  const firestorePayload = {
    ownerId: user.uid,
    brandName: rec.brandName.slice(0, 120),
    slug: rec.slug.slice(0, 120),
    niche: rec.niche.slice(0, 120),
    region: rec.region.slice(0, 120),
    oneLiner: rec.oneLiner.slice(0, 300),
    coreOffer: (rec.coreOffer || '').slice(0, 300),
    workflow: ['launch', 'weekly-content', 'paid-ads', 'local-gbp'].includes(rec.workflow) ? rec.workflow : 'launch',
    tones: Array.isArray(rec.tones) && rec.tones.length ? rec.tones.slice(0, 8) : ['direct', 'warm'],
    primaryHex: /^#[0-9a-fA-F]{6}$/.test(rec.primaryHex) ? rec.primaryHex : '#1C1917',
    accentHex: /^#[0-9a-fA-F]{6}$/.test(rec.accentHex) ? rec.accentHex : '#C2410C',
    persona: (rec.persona || '').slice(0, 200),
    northStar: (rec.northStar || '').slice(0, 200),
    painPoints: (rec.painPoints || '').slice(0, 500),
    websiteUrl: (rec.websiteUrl || '').slice(0, 300),
    instagram: (rec.instagram || '').slice(0, 120),
    linkedin: (rec.linkedin || '').slice(0, 200),
    whatsapp: (rec.whatsapp || '').slice(0, 60),
    gbpEnabled: Boolean(rec.gbpEnabled),
    gbpCategory: (rec.gbpCategory || '').slice(0, 120),
    gbpPostDay: (rec.gbpPostDay || 'Tuesday').slice(0, 20),
  };
  try {
    if (currentDocId) {
      const ref = doc(db, 'brands', currentDocId);
      await updateDoc(ref, {
        ...firestorePayload,
        updatedAt: serverTimestamp(),
      });
      $('form-status').textContent = `Updated "${rec.brandName}".`;
    } else {
      const docRef = await addDoc(collection(db, 'brands'), {
        ...firestorePayload,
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
  const name = $('brandName').value.trim() || 'this brand';
  if (!confirm(`Delete saved brand profile "${name}"? This cannot be undone.`)) return;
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

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function getApiKey() {
  try { return (localStorage.getItem(API_KEY_STORAGE) || '').trim(); } catch { return ''; }
}
function syncKeyUI() {
  const saved = getApiKey();
  if (saved) {
    $('api-key-input').value = saved;
    $('btn-clear-key').style.display = 'inline-flex';
  } else {
    $('btn-clear-key').style.display = 'none';
  }
}

function buildBrandYaml(rec, ctx) {
  const q = (v) => `'${String(v ?? '').replace(/'/g, "''")}'`;
  const preset = RF_PRESETS[rec.slug] || {};
  const never = [...new Set([...(preset.neverSay || []), 'delve', 'tapestry', 'game-changer', 'revolutionize', 'unlock the power of'])];
  const lines = [
    `slug: ${q(ctx.slug)}`,
    `name: ${q(ctx.brand_name)}`,
    `category: ${q(ctx.niche)}`,
    `fps: 30`,
    `colours:`,
    `- ${q(rec.primaryHex)}`,
    `- ${q('#FAF8F5')}`,
    `- ${q(rec.accentHex)}`,
    `fonts: []`,
    `logo:`,
    `  corner: top-left`,
    `  max_width_pct: 18.0`,
    `  margin_pct: 4.0`,
    `  show: all`,
    `  shadow: true`,
    `text:`,
    `  max_chars_per_line: 28`,
    `  safe_margin_pct: 8.0`,
    `never:`,
    ...never.map((n) => `- ${q(n)}`),
    `taglines:`,
    `- ${q(ctx.identity.one_liner)}`,
    `caption_rules:`,
  ];
  if (preset.cta) lines.push(`- ${q(`CTA (once, last line before hashtags): ${preset.cta}`)}`);
  lines.push(`- ${q('Meta: max 2,200 chars and max 5 hashtags')}`);
  lines.push(`- ${q('LinkedIn: max 3,000 chars and never "link in bio"')}`);
  return lines.join('\n') + '\n';
}

function validateCopyRules(text, preset = {}) {
  const warnings = [];
  const tags = (text.match(/(?<!\w)#\w+/g) || []).length;
  if (/link\s+in\s+(the\s+|my\s+|our\s+)?bio/i.test(text)) warnings.push('Contains "link in bio" (forbidden on LinkedIn).');
  if (tags > 5) warnings.push(`Found ${tags} hashtags (Meta max is 5 per post).`);
  if (preset.cta && !text.includes(preset.cta)) warnings.push(`Missing exact CTA: "${preset.cta}"`);
  return warnings;
}

function downloadReelFactoryBundle() {
  const rec = getFormRecord();
  const ctx = getBrandContextJson(rec);
  const wf = WORKFLOWS[rec.workflow] || WORKFLOWS.launch;
  const yaml = buildBrandYaml(rec, ctx);
  const mediaSrc = getRawMediaSource(ctx.slug);
  const clips = getConnectedClips(ctx.slug);
  const clipsBlock = clips.length
    ? `\n**Connected Clips (${clips.length}):**\n${clips.map((c) => `- ${c.relPath || c.name} (${formatClipSize(c.size)})`).join('\n')}`
    : '';
  const parts = [
    `# Reel Factory Handoff Pack — ${ctx.brand_name}`,
    `Generated from Brand OS (${rec.workflow} · ${wf.chain.length} pipelines).`,
    `Place \`brand.yaml\` in \`~/ReelStudio/brands/${ctx.slug}/brand.yaml\` and copy each deliverable into \`~/ReelStudio/jobs/<id>/\`.`,
    mediaSrc ? `\n**Raw Media Source (Drive / Local):** \`${mediaSrc}\`` : '',
    clipsBlock,
    ``,
    `## brand.yaml`,
    `\`\`\`yaml`,
    yaml.trim(),
    `\`\`\``,
    ``,
    `## brand-context.json`,
    `\`\`\`json`,
    JSON.stringify(ctx, null, 2),
    `\`\`\``,
    ``,
    `## Platform Rules (Meta & LinkedIn)`,
    `- Video: 30 fps, max 500 MB, small copy < 10 MB, -14 LUFS`,
    `- Meta: 1080×1920 reel, 1080×1350 post/carousel, max 2,200 chars, max 5 hashtags`,
    `- LinkedIn: 1080×1350 reel (re-rendered), PDF carousel, max 3,000 chars, never "link in bio"`,
    ``,
    `## Generated Deliverables`,
  ];
  let hasOutput = false;
  wf.chain.forEach(([repo, track, handoff], idx) => {
    const out = stepOutputs[getStepKey(ctx.slug, rec.workflow, idx)];
    if (out) {
      hasOutput = true;
      parts.push(`\n### Step ${idx + 1}: ${repo} (${track}) → \`${handoff}\`\n\n${out}\n`);
    }
  });
  if (!hasOutput) {
    parts.push(`\n_(No steps run yet — click Run All Steps first to populate deliverables here.)_\n`);
  }
  downloadFile(`${ctx.slug}-reel-factory-handoff.md`, parts.filter((x) => x !== '').join('\n'), 'text/markdown');
  $('run-status').textContent = `Exported Reel Factory handoff pack for "${ctx.brand_name}".`;
}

function buildSampleOutput(ctx, repo, track, desc, handoff) {
  const title = FRIENDLY_TITLES[`${repo}:${track}`] || repo;
  const offer = ctx.identity?.core_offer || 'Book a free intro visit';
  const pain = ctx.audience_personas?.[0]?.pain_points?.[0] || 'finding a brand they can trust';
  return [
    `> **Sample Preview** *(add your free AI key anytime on the Plan tab for custom writing)*`,
    ``,
    `## ${title} — ${ctx.brand_name}`,
    `**Focus:** ${desc}`,
    ``,
    `### Key Direction`,
    `- **Who it's for:** ${ctx.audience_personas?.[0]?.name || 'Your ideal customers'} in ${ctx.region}`,
    `- **Main problem we solve:** ${pain}`,
    `- **What to highlight:** ${ctx.identity?.one_liner || ctx.niche}`,
    `- **Call to action:** ${offer}`,
    ``,
    `### Ready-to-Use Draft`,
    `Tired of ${pain}? At **${ctx.brand_name}**, we make ${ctx.niche.toLowerCase()} feel effortless for people in ${ctx.region}.`,
    ``,
    `${offer} — message us on ${ctx.channels?.instagram || 'Instagram'} or visit ${ctx.channels?.website_url || 'our page'} today.`,
  ].join('\n');
}

async function runStep(idx) {
  const apiKey = getApiKey();
  const rec = getFormRecord();
  const ctx = getBrandContextJson(rec);
  const wf = WORKFLOWS[rec.workflow] || WORKFLOWS.launch;
  const item = wf.chain[idx];
  if (!item) return false;
  const [repo, track, handoff, desc] = item;
  const key = getStepKey(ctx.slug, rec.workflow, idx);
  const preset = RF_PRESETS[rec.slug] || {};
  const mediaSrc = getRawMediaSource(ctx.slug);

  // Instant no-key sample preview so novices never hit a dead-end wall
  if (!apiKey) {
    stepOutputs[key] = buildSampleOutput(ctx, repo, track, desc, handoff);
    stepStates[key] = 'done';
    stepErrors[key] = '';
    persistStepOutputs();
    $('run-status').textContent = `Created sample preview for Step ${idx + 1}. Add a free AI key anytime for custom writing.`;
    render();
    return true;
  }

  // Chain previous completed step outputs (trimmed for context window)
  const prior = [];
  for (let i = 0; i < idx; i++) {
    const prev = stepOutputs[getStepKey(ctx.slug, rec.workflow, i)];
    if (prev) prior.push(`### Prior Step ${i + 1} (${wf.chain[i][0]})\n${prev.slice(0, 1200)}`);
  }

  const systemPrompt = [
    `You are Brand OS running pipeline "${repo}" (track: "${track}") for the brand "${ctx.brand_name}".`,
    `Task: ${desc}. Deliverable file: ${handoff}.`,
    `Write crisp, concrete, ready-to-publish Markdown directly — no preamble, no meta-commentary.`,
    `Strict brand rules:`,
    `- Never use banned AI clichés: ${ctx.identity.brand_voice.banned_ai_cliches.join(', ')}.`,
    preset.neverSay?.length ? `- Never say: ${preset.neverSay.join(', ')}.` : '',
    preset.cta ? `- Use exact CTA once, last line before hashtags: ${preset.cta}` : '',
    mediaSrc ? `- Raw footage/photos folder: ${mediaSrc}` : '',
    `- Meta limits: max 2,200 chars, max 5 hashtags, 1080×1920 reel / 1080×1350 post.`,
    `- LinkedIn limits: max 3,000 chars, NEVER write "link in bio", 1080×1350 reel / PDF carousel.`,
  ].filter(Boolean).join('\n');

  const userPrompt = [
    `Brand Context JSON:\n${JSON.stringify(ctx, null, 2)}`,
    prior.length ? `Previous Step Outputs:\n${prior.join('\n\n')}` : '',
    `Produce the complete Markdown deliverable for \`${handoff}\` now.`,
  ].filter(Boolean).join('\n\n');

  stepStates[key] = 'running';
  stepErrors[key] = '';
  $('run-status').textContent = `Running Step ${idx + 1}/${wf.chain.length}: ${repo}…`;
  render();

  const controller = new AbortController();
  activeAbort = controller;
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 2048 },
        }),
      }
    );
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data?.error?.message || `HTTP ${resp.status}`);
    }
    const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
    if (!text) throw new Error('Empty response returned.');
    const warns = /copy|social|ads|gbp|script/i.test(`${repo} ${handoff}`) ? validateCopyRules(text, preset) : [];
    stepOutputs[key] = warns.length ? `${text}\n\n---\n**QA Notes:**\n${warns.map((w) => `- ${w}`).join('\n')}` : text;
    stepStates[key] = 'done';
    persistStepOutputs();
    $('run-status').textContent = `Step ${idx + 1} (${repo}) complete — review below or click Run Next Step.`;
    return true;
  } catch (err) {
    if (err.name === 'AbortError') {
      stepStates[key] = 'idle';
      $('run-status').textContent = `Stopped at Step ${idx + 1}.`;
    } else {
      stepStates[key] = 'error';
      stepErrors[key] = err?.message || String(err);
      $('run-status').textContent = `Step ${idx + 1} failed: ${stepErrors[key]}`;
    }
    return false;
  } finally {
    if (activeAbort === controller) activeAbort = null;
    render();
  }
}

async function runAllSteps() {
  const rec = getFormRecord();
  const wf = WORKFLOWS[rec.workflow] || WORKFLOWS.launch;
  isRunningAll = true;
  $('btn-run-all').disabled = true;
  $('btn-stop-run').style.display = 'inline-flex';
  try {
    for (let i = 0; i < wf.chain.length; i++) {
      if (!isRunningAll) break;
      const ok = await runStep(i);
      if (!ok) break;
    }
    if (!getApiKey()) {
      $('run-status').textContent = `Done! Created ${wf.chain.length} sample previews. Add a free AI key anytime to generate custom writing.`;
    }
  } finally {
    isRunningAll = false;
    $('btn-run-all').disabled = false;
    $('btn-stop-run').style.display = 'none';
  }
}

$('btn-save-key').addEventListener('click', () => {
  const val = $('api-key-input').value.trim();
  if (!val) {
    $('run-status').textContent = 'Enter a key before saving.';
    return;
  }
  try { localStorage.setItem(API_KEY_STORAGE, val); } catch {}
  syncKeyUI();
  $('run-status').textContent = 'Key saved locally in this browser. Click Run All Steps to start.';
});
$('btn-clear-key').addEventListener('click', () => {
  try { localStorage.removeItem(API_KEY_STORAGE); } catch {}
  $('api-key-input').value = '';
  syncKeyUI();
  $('run-status').textContent = 'Cleared API key from this browser.';
});
$('btn-run-all').addEventListener('click', runAllSteps);
$('btn-stop-run').addEventListener('click', () => {
  isRunningAll = false;
  if (activeAbort) activeAbort.abort();
});
$('btn-dl-brand-yaml').addEventListener('click', () => {
  const rec = getFormRecord();
  const ctx = getBrandContextJson(rec);
  downloadFile(`${ctx.slug}-brand.yaml`, buildBrandYaml(rec, ctx), 'text/yaml');
});
$('btn-dl-rf-bundle').addEventListener('click', downloadReelFactoryBundle);
$('btn-dl-rf-bundle-2').addEventListener('click', downloadReelFactoryBundle);

function handlePickedMedia(fileList) {
  const rec = getFormRecord();
  const files = [...(fileList || [])].filter((f) => /^(video|image)\//i.test(f.type) || /\.(mp4|mov|m4v|jpg|jpeg|png|webp)$/i.test(f.name));
  if (!files.length) return;
  const manifest = files.map((f) => ({
    name: f.name,
    relPath: f.webkitRelativePath || f.name,
    size: f.size || 0,
    type: f.type || 'media',
  }));
  const existing = getConnectedClips(rec.slug);
  const seen = new Set(existing.map((c) => c.relPath));
  const merged = [...existing, ...manifest.filter((c) => !seen.has(c.relPath))];
  setConnectedClips(rec.slug, merged);
  render();
  $('run-status').textContent = `Connected ${manifest.length} media file(s) locally (nothing uploaded).`;
}

$('raw-media-folder-input')?.addEventListener('change', (e) => {
  handlePickedMedia(e.target.files);
  e.target.value = '';
});
$('raw-media-files-input')?.addEventListener('change', (e) => {
  handlePickedMedia(e.target.files);
  e.target.value = '';
});
$('raw-media-source')?.addEventListener('input', (e) => {
  const rec = getFormRecord();
  setRawMediaSource(rec.slug, e.target.value.trim());
});
$('btn-clear-media')?.addEventListener('click', () => {
  const rec = getFormRecord();
  setConnectedClips(rec.slug, []);
  setRawMediaSource(rec.slug, '');
  if ($('raw-media-source')) $('raw-media-source').value = '';
  render();
  $('run-status').textContent = 'Cleared connected media clips.';
});

const RF_URL_STORAGE = 'brand_os_rf_url_v1';
function getRfBaseUrl() {
  try {
    return ($('rf-url-input')?.value || localStorage.getItem(RF_URL_STORAGE) || 'http://127.0.0.1:8800').trim().replace(/\/+$/, '');
  } catch {
    return 'http://127.0.0.1:8800';
  }
}
$('rf-url-input')?.addEventListener('change', (e) => {
  const val = e.target.value.trim().replace(/\/+$/, '') || 'http://127.0.0.1:8800';
  try { localStorage.setItem(RF_URL_STORAGE, val); } catch {}
  if ($('link-open-rf')) $('link-open-rf').href = val;
});

$('btn-send-rf')?.addEventListener('click', async () => {
  const rec = getFormRecord();
  const ctx = getBrandContextJson(rec);
  const wf = WORKFLOWS[rec.workflow] || WORKFLOWS.launch;
  const base = getRfBaseUrl();
  const statusEl = $('rf-bridge-status');
  const findOutput = (re) => {
    for (let i = 0; i < wf.chain.length; i++) {
      const [repo, , handoff] = wf.chain[i];
      if (re.test(`${repo} ${handoff}`)) {
        const val = stepOutputs[getStepKey(ctx.slug, rec.workflow, i)];
        if (val) return val;
      }
    }
    return '';
  };
  const payload = {
    brand: ctx.slug,
    route: 'reel',
    platform: 'both',
    brief_md: findOutput(/brief|positioning|brand-setup|dossier/i) || `# ${ctx.brand_name}\n${ctx.identity.one_liner}\n\nOffer: ${ctx.identity.core_offer}`,
    script_md: findOutput(/script|video|reel|voice/i),
    caption_meta: findOutput(/social|copy|launch-calendar|weekly-posts/i),
    caption_linkedin: findOutput(/linkedin|social|copy/i),
    style_preferences: ctx.reel_factory || {},
    raw_media_source: getRawMediaSource(ctx.slug),
    connected_clips: getConnectedClips(ctx.slug),
  };
  statusEl.textContent = `Sending "${ctx.brand_name}" to Reel Factory (${base})…`;
  try {
    const resp = await fetch(`${base}/api/jobs/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || `HTTP ${resp.status}`);
    const jid = data.id;
    const jobUrl = `${base}/pipeline/${jid}`;
    statusEl.innerHTML = `<strong>Created Job #${escapeHtml(jid)}!</strong> Skipped steps: ${(data.skip_steps || []).join(', ') || 'none'}. <a href="${escapeHtml(jobUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent);font-weight:700;text-decoration:underline">Open Job in Reel Factory →</a>`;
  } catch (err) {
    statusEl.innerHTML = `Could not reach Reel Factory at <code>${escapeHtml(base)}</code>. Start your local/Docker studio (<code>docker compose up</code>) — or click <strong>Download Pack</strong> to import later.`;
  }
});

document.querySelectorAll('.rf-preset').forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = RF_PRESETS[btn.dataset.rf];
    if (!preset) return;
    loadRecordIntoForm(preset, null);
    $('form-status').textContent = `Loaded Reel Factory kit: ${preset.brandName}.`;
  });
});

const SIMPLE_TEMPLATES = {
  coffee: {
    brandName: 'Kora Brew Coffee',
    niche: 'Specialty Coffee Shop',
    region: 'Bengaluru, India',
    oneLiner: 'Single-origin pour-overs roasted fresh every morning in Indiranagar.',
    coreOffer: 'First tasting flight 50% off + weekly fresh-bean subscription',
    workflow: 'weekly-content',
    tones: ['direct', 'warm', 'evidence-backed'],
    primaryHex: '#1C1917',
    accentHex: '#C2410C',
    persona: 'Founders, designers & remote workers (24–40)',
    northStar: '60 walk-ins & 25 subscriptions/week',
    painPoints: 'Burnt chain coffee, noisy cafes, stale beans',
    websiteUrl: 'https://korabrew.in',
    instagram: '@korabrew.blr',
    linkedin: '',
    whatsapp: '+91-98450-12345',
    gbpEnabled: true,
    gbpCategory: 'Coffee Shop',
    gbpPostDay: 'Tuesday',
  },
  wellness: {
    brandName: 'Calm Path Wellness',
    niche: 'Holistic Wellness & Coaching',
    region: 'Mumbai, India & Online',
    oneLiner: 'Practical mindfulness and stress-recovery coaching for busy professionals.',
    coreOffer: 'Free 20-minute clarity call',
    workflow: 'launch',
    tones: ['warm', 'editorial-luxury', 'direct'],
    primaryHex: '#58406F',
    accentHex: '#D9B87E',
    persona: 'Working adults (25–48) feeling burnt out',
    northStar: '15 clarity calls/week',
    painPoints: 'Chronic stress, trouble switching off, generic advice',
    websiteUrl: '',
    instagram: '@calmpath.wellness',
    linkedin: '',
    whatsapp: '',
    gbpEnabled: true,
    gbpCategory: 'Wellness Center',
    gbpPostDay: 'Wednesday',
  },
  bakery: {
    brandName: 'Warm Crumb Bakery',
    niche: 'Artisan Bakery & Cakes',
    region: 'Hyderabad, India',
    oneLiner: 'Small-batch sourdough, pastries, and celebration cakes baked fresh daily.',
    coreOffer: '10% off your first weekend pastry box',
    workflow: 'local-gbp',
    tones: ['warm', 'direct'],
    primaryHex: '#541F0F',
    accentHex: '#C9A24A',
    persona: 'Local families & office teams',
    northStar: '40 weekend orders/week',
    painPoints: 'Dry premade cakes, late delivery, inconsistent taste',
    websiteUrl: '',
    instagram: '@warmcrumb.hyd',
    linkedin: '',
    whatsapp: '',
    gbpEnabled: true,
    gbpCategory: 'Bakery',
    gbpPostDay: 'Friday',
  },
};

document.querySelectorAll('.tpl-preset').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tpl = SIMPLE_TEMPLATES[btn.dataset.tpl];
    if (!tpl) return;
    activePresetSlug = null;
    loadRecordIntoForm(tpl, null);
    $('form-status').textContent = `Loaded example: ${tpl.brandName}. Edit any field to make it yours!`;
  });
});

document.querySelectorAll('.goal-pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    $('workflow').value = pill.dataset.goal;
    render();
  });
});

function populateStyleSelects() {
  const cleanLabel = (raw) =>
    String(raw)
      .replace(/\s*\((?:SVG|three\.js)\)/gi, '')
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim();
  const fillSelect = (id, items) => {
    const el = $(id);
    if (!el || !Array.isArray(items)) return;
    el.innerHTML = items.map((item) => {
      const val = typeof item === 'string' ? item : item.id;
      const raw = typeof item === 'string' ? item : (item.name || item.id);
      return `<option value="${escapeHtml(val)}">${escapeHtml(cleanLabel(raw))}</option>`;
    }).join('');
  };
  fillSelect('rfAnimationStyle', stylesCatalog.animation_styles);
  fillSelect('rfReelTemplate', stylesCatalog.reel_templates);
  fillSelect('rfCaptionTemplate', stylesCatalog.caption_templates);
  fillSelect('rfGradeLook', stylesCatalog.grade_looks);
}

const SECRETS_STORAGE = 'brand_os_secrets_vault_v1';
const SECRET_GROUPS = [
  {
    title: 'AI & Workflow Runner',
    items: [
      { key: 'RS_GEMINI_API_KEY', label: 'Gemini API Key', hint: 'Shared by Brand OS one-click runner & Reel Factory AI posters/covers', secret: true },
    ],
  },
  {
    title: 'Instagram & Meta Publishing',
    items: [
      { key: 'RS_IG_APP_ID', label: 'Meta App ID', hint: 'Non-secret app identifier', secret: false },
      { key: 'RS_IG_APP_SECRET', label: 'Meta App Secret', hint: 'Renew before 5 Feb 2027 (Keychain: reel-studio-meta / app-secret)', secret: true },
      { key: 'RS_IG_TOKEN_NIA_HYDERABAD', label: 'IG Token — NIA Hyderabad', hint: 'Long-lived token (Keychain: reel-studio-instagram / nia-hyderabad)', secret: true },
      { key: 'RS_IG_TOKEN_THE_WEEKENDER_EDIT', label: 'IG Token — The Weekender Edit', hint: 'Optional', secret: true },
      { key: 'RS_IG_TOKEN_TYA_CLUB', label: 'IG Token — TYA Club', hint: 'Optional', secret: true },
      { key: 'RS_IG_TOKEN_HERMES_CAKES_AND_MORE', label: 'IG Token — Hermes Cakes', hint: 'Optional', secret: true },
    ],
  },
  {
    title: 'Media Host (FTPS for Instagram)',
    items: [
      { key: 'RS_MEDIA_FTP_HOST', label: 'FTPS Host', hint: 'Hostname for public image staging', secret: false },
      { key: 'RS_MEDIA_FTP_USER', label: 'FTPS Username', hint: 'Account username', secret: false },
      { key: 'RS_MEDIA_FTP_DIR', label: 'FTPS Directory', hint: 'Remote upload folder', secret: false },
      { key: 'RS_MEDIA_BASE_URL', label: 'Public HTTPS Base URL', hint: 'URL Instagram reads photos from', secret: false },
      { key: 'RS_MEDIA_FTP_PASSWORD', label: 'FTPS Password', hint: 'Keychain: reel-studio-ftp / media', secret: true },
    ],
  },
  {
    title: 'Stock Footage, Automation & Safety',
    items: [
      { key: 'RS_PEXELS_KEY', label: 'Pexels API Key', hint: 'Optional stock footage', secret: true },
      { key: 'RS_PIXABAY_KEY', label: 'Pixabay API Key', hint: 'Optional stock footage', secret: true },
      { key: 'N8N_PUBLISH_WEBHOOK_URL', label: 'n8n Publish Webhook URL', hint: 'Optional auto-publishing glue', secret: true },
      { key: 'RS_NO_POST', label: 'Safety Posting Lock (1 = OFF)', hint: 'Keep 1 on test machines; 0 enables live posting', secret: false, defaultValue: '1' },
    ],
  },
];

function loadSecretsMap() {
  try {
    const raw = localStorage.getItem(SECRETS_STORAGE);
    const map = raw ? JSON.parse(raw) : {};
    const runnerKey = getApiKey();
    if (runnerKey && !map.RS_GEMINI_API_KEY) map.RS_GEMINI_API_KEY = runnerKey;
    return map;
  } catch {
    return {};
  }
}

function saveSecretsMap(map) {
  try { localStorage.setItem(SECRETS_STORAGE, JSON.stringify(map)); } catch {}
  if (map.RS_GEMINI_API_KEY) {
    try { localStorage.setItem(API_KEY_STORAGE, map.RS_GEMINI_API_KEY); } catch {}
    syncKeyUI();
  }
}

function renderSecretsConsole() {
  const container = $('secrets-groups');
  if (!container) return;
  const map = loadSecretsMap();
  let configured = 0;
  let total = 0;
  container.innerHTML = SECRET_GROUPS.map((g) => {
    const rows = g.items.map((item) => {
      total++;
      const val = map[item.key] ?? item.defaultValue ?? '';
      const hasVal = String(val).trim().length > 0;
      if (hasVal) configured++;
      return `
        <div class="secret-row">
          <div class="secret-meta">
            <label for="sec-${item.key}" style="font-size:0.8rem;font-weight:600">${escapeHtml(item.label)}</label>
            <code style="font-size:0.68rem;color:var(--muted)">${escapeHtml(item.key)}</code>
            <span class="muted" style="font-size:0.7rem">${escapeHtml(item.hint)}</span>
          </div>
          <input id="sec-${item.key}" data-secret-key="${escapeHtml(item.key)}" type="${item.secret ? 'password' : 'text'}" autocomplete="off" value="${escapeHtml(val)}" placeholder="${item.secret ? 'Not set' : 'Optional'}" class="field-input" style="font-size:0.8rem;padding:0.38rem 0.6rem;width:100%" />
          <div class="secret-actions">
            ${item.secret ? `<button type="button" class="btn btn-sm btn-toggle-vis" data-target="sec-${item.key}">Show</button>` : ''}
            <span class="status-pill" data-state="${hasVal ? 'done' : 'idle'}">${hasVal ? 'Set' : 'Missing'}</span>
          </div>
        </div>
      `;
    }).join('');
    return `<div class="secret-group"><h3 style="font-size:0.85rem">${escapeHtml(g.title)}</h3>${rows}</div>`;
  }).join('');

  $('secrets-summary-badge').textContent = `${configured}/${total} configured`;
  container.querySelectorAll('.btn-toggle-vis').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inp = $(btn.dataset.target);
      if (!inp) return;
      const showing = inp.type === 'text';
      inp.type = showing ? 'password' : 'text';
      btn.textContent = showing ? 'Show' : 'Hide';
    });
  });
}

function collectSecretsFromInputs() {
  const map = {};
  document.querySelectorAll('[data-secret-key]').forEach((inp) => {
    const val = inp.value.trim();
    if (val) map[inp.dataset.secretKey] = val;
  });
  return map;
}

function b64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}
function unb64(str) {
  return Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
}

async function deriveVaultKey(passphrase, salt) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

$('btn-save-secrets')?.addEventListener('click', () => {
  const map = collectSecretsFromInputs();
  saveSecretsMap(map);
  renderSecretsConsole();
  $('secrets-status').textContent = `Saved ${Object.keys(map).length} values locally in this browser (synced Gemini key to workflow runner).`;
});

$('btn-wipe-secrets')?.addEventListener('click', () => {
  if (!confirm('Wipe ALL stored secrets from this browser? Export an encrypted vault first if you need a backup.')) return;
  try {
    localStorage.removeItem(SECRETS_STORAGE);
    localStorage.removeItem(API_KEY_STORAGE);
  } catch {}
  $('api-key-input').value = '';
  syncKeyUI();
  renderSecretsConsole();
  $('secrets-status').textContent = 'Wiped all stored secrets from this browser.';
});

$('btn-dl-env')?.addEventListener('click', () => {
  const map = collectSecretsFromInputs();
  saveSecretsMap(map);
  const lines = ['# Generated by Brand OS Admin Secrets Console — NEVER commit this file to Git.'];
  for (const [k, v] of Object.entries(map)) lines.push(`${k}=${v}`);
  if (!('RS_NO_POST' in map)) lines.push('RS_NO_POST=1');
  downloadFile('reel-factory.env', lines.join('\n') + '\n', 'text/plain');
  $('secrets-status').textContent = 'Downloaded .env file — place it next to docker-compose.yml as .env.';
});

$('btn-dl-keychain')?.addEventListener('click', () => {
  const lines = [
    '#!/usr/bin/env bash',
    '# Optional macOS Keychain setup for native Reel Factory (prompts securely without echoing).',
    'set -euo pipefail',
    'echo "1) Meta app secret (reel-studio-meta / app-secret)"',
    'security add-generic-password -U -s reel-studio-meta -a app-secret -w',
    'echo "2) Instagram token for nia-hyderabad"',
    'security add-generic-password -U -s reel-studio-instagram -a nia-hyderabad -w',
    'echo "3) FTPS media host password"',
    'security add-generic-password -U -s reel-studio-ftp -a media -w',
    'echo "4) Gemini API key (optional posters/covers)"',
    'security add-generic-password -U -s reel-studio-gemini -a api-key -w',
    'echo "Done. All 4 Keychain entries updated."',
  ];
  downloadFile('load-keychain.sh', lines.join('\n') + '\n', 'text/x-shellscript');
  $('secrets-status').textContent = 'Downloaded load-keychain.sh (contains zero secrets; prompts securely on macOS).';
});

$('btn-export-vault')?.addEventListener('click', async () => {
  const pass = $('vault-passphrase').value;
  if (!pass || pass.length < 8) {
    $('vault-passphrase').focus();
    $('secrets-status').textContent = 'Enter a master passphrase (at least 8 characters) to encrypt the vault.';
    return;
  }
  const map = collectSecretsFromInputs();
  saveSecretsMap(map);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveVaultKey(pass, salt);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(map)));
  const payload = { version: 1, cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA256-120000', salt: b64(salt), iv: b64(iv), data: b64(cipher) };
  downloadFile('brand-os-secrets.vault.json', JSON.stringify(payload, null, 2), 'application/json');
  $('secrets-status').textContent = 'Exported AES-256-GCM encrypted vault. Store it safely in Drive/USB and keep your passphrase separate.';
});

$('vault-import-file')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const text = await file.text();
  try {
    if (text.trim().startsWith('{')) {
      const payload = JSON.parse(text);
      if (!payload.data || !payload.salt || !payload.iv) throw new Error('Invalid vault format.');
      const pass = $('vault-passphrase').value;
      if (!pass) {
        $('vault-passphrase').focus();
        $('secrets-status').textContent = 'Enter the master passphrase above first, then import the encrypted vault again.';
        return;
      }
      const key = await deriveVaultKey(pass, unb64(payload.salt));
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(payload.iv) }, key, unb64(payload.data));
      const map = JSON.parse(new TextDecoder().decode(plain));
      saveSecretsMap(map);
      renderSecretsConsole();
      $('secrets-status').textContent = `Decrypted and imported ${Object.keys(map).length} secrets into this browser.`;
    } else {
      const map = loadSecretsMap();
      let count = 0;
      text.split(/\r?\n/).forEach((line) => {
        const s = line.trim();
        if (!s || s.startsWith('#') || !s.includes('=')) return;
        const idx = s.indexOf('=');
        const k = s.slice(0, idx).trim();
        const v = s.slice(idx + 1).trim();
        if (k && v) { map[k] = v; count++; }
      });
      saveSecretsMap(map);
      renderSecretsConsole();
      $('secrets-status').textContent = `Imported ${count} entries from .env into this browser.`;
    }
  } catch (err) {
    $('secrets-status').textContent = `Import failed: ${err?.message || 'wrong passphrase or invalid file'}`;
  }
});

function mapBrandJsonToForm(data) {
  const id = data.identity || {};
  const voice = id.brand_voice || {};
  const visual = id.visual_tokens || {};
  const ch = data.channels || {};
  const gbp = ch.google_business_profile || {};
  const p0 = Array.isArray(data.audience_personas) ? (data.audience_personas[0] || {}) : {};
  const rf = data.reel_factory || {};
  const cur = getFormRecord();
  return {
    ...cur,
    brandName: data.brandName || data.brand_name || data.name || cur.brandName,
    niche: data.niche || data.category || cur.niche,
    region: data.region || gbp.service_area || cur.region,
    oneLiner: data.oneLiner || id.one_liner || (Array.isArray(id.taglines) ? id.taglines[0] : '') || cur.oneLiner,
    coreOffer: data.coreOffer || id.core_offer || cur.coreOffer,
    workflow: data.workflow || cur.workflow,
    tones: Array.isArray(data.tones) ? data.tones : (Array.isArray(voice.tone) ? voice.tone : cur.tones),
    primaryHex: data.primaryHex || visual.primary_hex || (Array.isArray(visual.palette) ? visual.palette[0] : '') || cur.primaryHex,
    accentHex: data.accentHex || visual.accent_hex || (Array.isArray(visual.palette) ? (visual.palette[2] || visual.palette[1]) : '') || cur.accentHex,
    persona: data.persona || p0.name || cur.persona,
    northStar: data.northStar || (data.kpis && data.kpis.north_star_metric) || cur.northStar,
    painPoints: data.painPoints || (Array.isArray(p0.pain_points) ? p0.pain_points.join(', ') : '') || cur.painPoints,
    websiteUrl: data.websiteUrl || ch.website_url || cur.websiteUrl,
    instagram: data.instagram || ch.instagram || cur.instagram,
    linkedin: data.linkedin || ch.linkedin || cur.linkedin,
    whatsapp: data.whatsapp || ch.whatsapp_business || cur.whatsapp,
    gbpEnabled: typeof data.gbpEnabled === 'boolean' ? data.gbpEnabled : (typeof gbp.enabled === 'boolean' ? gbp.enabled : cur.gbpEnabled),
    gbpCategory: data.gbpCategory || gbp.primary_category || cur.gbpCategory,
    gbpPostDay: data.gbpPostDay || gbp.weekly_post_day || cur.gbpPostDay,
    rfAnimationStyle: data.rfAnimationStyle || rf.animation_style || cur.rfAnimationStyle,
    rfReelTemplate: data.rfReelTemplate || rf.reel_template || cur.rfReelTemplate,
    rfCaptionTemplate: data.rfCaptionTemplate || rf.caption_template || cur.rfCaptionTemplate,
    rfGradeLook: data.rfGradeLook || rf.grade_look || cur.rfGradeLook,
  };
}

function parseSimpleBrandYaml(text) {
  const out = {};
  const lines = text.split(/\r?\n/);
  const colours = [];
  const taglines = [];
  let section = '';
  for (const raw of lines) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    if (!raw.startsWith(' ') && !raw.startsWith('-') && raw.includes(':')) {
      const idx = raw.indexOf(':');
      const k = raw.slice(0, idx).trim();
      const v = raw.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
      section = k;
      if (k === 'name' && v) out.brandName = v;
      if (k === 'category' && v) out.niche = v;
      continue;
    }
    if (raw.trim().startsWith('- ')) {
      const item = raw.trim().slice(2).trim().replace(/^['"]|['"]$/g, '');
      if (section === 'colours' && /^#[0-9a-f]{6}$/i.test(item)) colours.push(item);
      if (section === 'taglines' && item) taglines.push(item);
    }
  }
  if (colours[0]) out.primaryHex = colours[0];
  if (colours[2] || colours[1]) out.accentHex = colours[2] || colours[1];
  if (taglines[0]) out.oneLiner = taglines[0];
  return out;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      resolve(res.includes(',') ? res.split(',')[1] : res);
    };
    reader.onerror = () => reject(reader.error || new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

async function handleBrandDocument(file) {
  if (!file) return;
  const status = $('brand-doc-status');
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const maxBytes = 8 * 1024 * 1024;
  if (file.size > maxBytes) {
    status.textContent = 'File is too large (max 8 MB).';
    return;
  }

  // Instant offline handling for structured brand files (no API key needed)
  if (ext === 'json') {
    try {
      const data = JSON.parse(await file.text());
      const merged = mapBrandJsonToForm(data);
      loadRecordIntoForm(merged, currentDocId);
      status.textContent = `Auto-filled from ${file.name}. Review fields below and click Save Brand Profile.`;
    } catch (err) {
      status.textContent = `Could not parse JSON: ${err?.message || err}`;
    }
    return;
  }
  if (ext === 'yaml' || ext === 'yml') {
    try {
      const partial = parseSimpleBrandYaml(await file.text());
      const merged = mapBrandJsonToForm(partial);
      loadRecordIntoForm(merged, currentDocId);
      status.textContent = `Auto-filled from ${file.name} (name, colors, positioning). Review and fill any missing fields.`;
    } catch (err) {
      status.textContent = `Could not parse YAML: ${err?.message || err}`;
    }
    return;
  }

  // AI extraction for PDF, image, TXT, MD, CSV using saved BYO key
  const apiKey = getApiKey();
  if (!apiKey) {
    status.textContent = `To extract brand info from ${file.name}, add your free Gemini API key in the Pipeline Chain runner (or Admin & Secrets tab) first.`;
    return;
  }

  status.textContent = `Reading ${file.name} and extracting brand info…`;
  try {
    const prompt = [
      'Extract brand intake details from this document and return ONLY a single valid JSON object (no markdown fences, no commentary).',
      'Use only these exact keys (omit keys not found in the document):',
      'brandName (string), niche (string), region (string), oneLiner (string), coreOffer (string),',
      'tones (array from: "direct","warm","evidence-backed","bold","witty","editorial-luxury"),',
      'primaryHex ("#RRGGBB"), accentHex ("#RRGGBB"), persona (string), northStar (string),',
      'painPoints (comma-separated string), websiteUrl (string starting with https://),',
      'instagram (string), linkedin (string), whatsapp (string),',
      'gbpEnabled (boolean), gbpCategory (string),',
      'gbpPostDay ("Monday"|"Tuesday"|"Wednesday"|"Thursday"|"Friday"|"Saturday").',
    ].join(' ');

    const isText = ['txt', 'md', 'csv'].includes(ext);
    const parts = [{ text: prompt }];
    if (isText) {
      const docText = (await file.text()).slice(0, 24000);
      parts.push({ text: `\n\nDocument (${file.name}):\n${docText}` });
    } else {
      const mimeMap = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
      const mimeType = file.type || mimeMap[ext] || 'application/octet-stream';
      const data = await fileToBase64(file);
      parts.push({ inline_data: { mime_type: mimeType, data } });
    }

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
        }),
      }
    );
    const json = await resp.json();
    if (!resp.ok) throw new Error(json?.error?.message || `HTTP ${resp.status}`);
    const rawText = (json?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const extracted = JSON.parse(cleaned);
    const count = Object.keys(extracted).filter((k) => extracted[k] !== '' && extracted[k] !== null && extracted[k] !== undefined).length;
    loadRecordIntoForm(mapBrandJsonToForm(extracted), currentDocId);
    status.textContent = `Extracted ${count} fields from ${file.name}. Review carefully, then click Save Brand Profile.`;
  } catch (err) {
    status.textContent = `Extraction failed: ${err?.message || String(err)}`;
  }
}

$('brand-doc-input')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  handleBrandDocument(file);
});

const dropZone = $('brand-doc-drop');
if (dropZone) {
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.style.borderColor = 'var(--accent)';
  });
  dropZone.addEventListener('dragleave', () => {
    dropZone.style.borderColor = 'var(--border)';
  });
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.style.borderColor = 'var(--border)';
    const file = e.dataTransfer?.files?.[0];
    handleBrandDocument(file);
  });
}

const UI_MODE_STORAGE = 'brand_os_ui_mode';
function applyUiMode(mode) {
  const isSimple = mode !== 'advanced';
  document.body.classList.toggle('mode-simple', isSimple);
  const bSimple = $('btn-mode-simple');
  const bAdv = $('btn-mode-adv');
  if (bSimple) bSimple.setAttribute('aria-pressed', String(isSimple));
  if (bAdv) bAdv.setAttribute('aria-pressed', String(!isSimple));
  if (isSimple) {
    const activeTab = document.querySelector('[role="tab"][aria-selected="true"]');
    if (activeTab && activeTab.classList.contains('adv-only')) {
      selectTab($('tab-chain'));
    }
  }
  try { localStorage.setItem(UI_MODE_STORAGE, isSimple ? 'simple' : 'advanced'); } catch {}
}
$('btn-mode-simple')?.addEventListener('click', () => applyUiMode('simple'));
$('btn-mode-adv')?.addEventListener('click', () => applyUiMode('advanced'));

$('intake-form').addEventListener('input', render);
$('intake-form').addEventListener('change', render);
populateStyleSelects();
syncKeyUI();
renderSecretsConsole();
applyUiMode((() => { try { return localStorage.getItem(UI_MODE_STORAGE) || 'simple'; } catch { return 'simple'; } })());
render();
