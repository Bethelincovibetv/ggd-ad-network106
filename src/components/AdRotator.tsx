import React, { useState, useEffect, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Code, Eye, Plus, Edit, Trash2, BarChart3, Calendar, CreditCard, RotateCcw, Upload, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase, SUPABASE_URL, SUPABASE_PROJECT_ID } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import AdCreationForm from "./AdCreationForm";
import AdDisplayPreview from "./AdDisplayPreview";
import { MarketingLinkGeneratorModal } from "./MarketingLinkGeneratorModal";
import { generateBannerIdempotencyKey } from "@/lib/bannerAds";
import { createBannerAdIdempotent } from "@/services/bannerAdService";
import {
  normalizeAdAnimationType,
  normalizeAdCreativeMeta,
  resolveSafeAdAnimationType,
} from "@/lib/adAnimation";
import RichMediaFormatConfigurator from "@/components/ads/RichMediaFormatConfigurator";
import { useEnabledAdFormats } from "@/hooks/useEnabledAdFormats";

const AdRotator = () => {
  const { enabledFormats } = useEnabledAdFormats();
  const [ads, setAds] = useState<any[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [submittingAd, setSubmittingAd] = useState(false);
  const paymentInFlightRef = useRef(false);
  const [editingAd, setEditingAd] = useState<any | null>(null);
  const [rotatorCode, setRotatorCode] = useState('');
  const [linkGenOpen, setLinkGenOpen] = useState(false);

  useEffect(() => { fetchAds(); }, []);

  const fetchAds = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from('ads').select('*').eq('user_id', user.id).order('created_at', { ascending: false });
    setAds(data || []);
  };

  const handlePayment = async (adData: any): Promise<boolean> => {
    if (paymentInFlightRef.current) return false;
    paymentInFlightRef.current = true;
    setSubmittingAd(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return false;

      const amount = adData.durationDays * 1.00;
      const startDate = new Date();
      const endDate = new Date();
      endDate.setDate(startDate.getDate() + adData.durationDays);

      // Upload image if it's a data URL
      let imageUrl = adData.imageUrl || null;
      if (imageUrl && imageUrl.startsWith('data:')) {
        const base64 = imageUrl.split(',')[1];
        const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
        const fileName = `${user.id}/${Date.now()}.jpg`;
        const { data: uploadData } = await supabase.storage.from('ad-images').upload(fileName, bytes, { contentType: 'image/jpeg' });
        if (uploadData) {
          const { data: urlData } = supabase.storage.from('ad-images').getPublicUrl(fileName);
          imageUrl = urlData.publicUrl;
        }
      }

      const isWatch = adData.adType === 'watch';
      const idempotencyKey =
        typeof adData.idempotencyKey === 'string' && adData.idempotencyKey.trim()
          ? adData.idempotencyKey.trim()
          : generateBannerIdempotencyKey('rotator_ad');

      const result = await createBannerAdIdempotent({
        idempotencyKey,
        title: adData.title,
        description: adData.description || (isWatch ? 'Watch and earn credits' : ''),
        target_url: isWatch ? (adData.youtubeUrl || '') : adData.targetUrl,
        image_url: imageUrl,
        duration_days: Number(adData.durationDays) || 7,
        is_active: false,
        approved: false,
        ad_type: isWatch ? 'watch' : 'banner',
        target_state: adData.targetState && adData.targetState !== 'all' ? adData.targetState : null,
        expires_at: isWatch ? null : endDate.toISOString(),
        animation_type: isWatch ? 'none' : resolveSafeAdAnimationType(adData.animationType, enabledFormats),
        creative_meta: isWatch
          ? {}
          : normalizeAdCreativeMeta(
              adData.creativeMeta || { reveal_message: adData.revealMessage || '' },
              resolveSafeAdAnimationType(adData.animationType, enabledFormats),
            ),
        deduct_credits: false,
        youtube_url: isWatch ? adData.youtubeUrl : null,
        watch_duration_seconds: isWatch ? adData.watchDurationSeconds : null,
        reward_credits: isWatch ? adData.rewardCredits : null,
        budget_credits: isWatch ? adData.budgetCredits : null,
      });

      if (!result.success) {
        toast.error(result.error || "Failed to create ad");
        return false;
      }

      if (result.alreadyExists) {
        toast.success('Campaign already submitted — restored your existing ad.');
      } else {
        toast.success(isWatch ? 'Watch ad submitted for admin approval!' : `Ad submitted for review. Payment of $${amount.toFixed(2)} processed.`);
      }
      setIsCreating(false);
      await fetchAds();
      return true;
    } finally {
      paymentInFlightRef.current = false;
      setSubmittingAd(false);
    }
  };

  const handleDeleteAd = async (id: string) => {
    await supabase.from('ads').delete().eq('id', id);
    toast.success("Ad deleted!");
    fetchAds();
  };

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && editingAd) {
      const reader = new FileReader();
      reader.onload = (e) => {
        setEditingAd({ ...editingAd, image_url: e.target?.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleUpdateAd = async () => {
    if (!editingAd) return;
    if (!editingAd.title.trim() || !editingAd.target_url.trim()) {
      toast.error("Please fill in required fields");
      return;
    }

    let imageUrl = editingAd.image_url;
    if (imageUrl && imageUrl.startsWith('data:')) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const base64 = imageUrl.split(',')[1];
        const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
        const fileName = `${user.id}/${Date.now()}.jpg`;
        const { data: uploadData } = await supabase.storage.from('ad-images').upload(fileName, bytes, { contentType: 'image/jpeg' });
        if (uploadData) {
          const { data: urlData } = supabase.storage.from('ad-images').getPublicUrl(fileName);
          imageUrl = urlData.publicUrl;
        }
      }
    }

    const nextFormat = resolveSafeAdAnimationType(editingAd.animation_type, enabledFormats);
    const nextMeta = normalizeAdCreativeMeta(editingAd.creative_meta, nextFormat);

    await supabase.from('ads').update({
      title: editingAd.title,
      description: editingAd.description,
      target_url: editingAd.target_url,
      image_url: imageUrl,
      is_active: editingAd.is_active,
      animation_type: nextFormat,
      creative_meta: nextMeta as unknown as Json,
    }).eq('id', editingAd.id);

    setEditingAd(null);
    toast.success("Ad updated!");
    fetchAds();
  };

  const generateRotatorCode = () => {
    const apiEndpoint = `${SUPABASE_URL}/functions/v1/serve-ads`;

    const rotatorHtml = `<!-- GGD Ad Network - Paste this anywhere on your site -->
<div id="ggd-ad-rotator" style="max-width:340px;margin:20px auto;font-family:system-ui,-apple-system,Arial,sans-serif;"></div>
<script>
(function(){
  var API = ${JSON.stringify(apiEndpoint)};
  var container = document.getElementById("ggd-ad-rotator");
  if (!container) return;
  var ads = [], idx = 0, activeAd = null;
  var activeCleanup = null;
  var rotateTimer = null;
  var viewableTimer = null, pauseUntil = 0, isVisible = false, interactionActive = false;
  var fetched = false, fetching = false;
  var trackedImpressions = {};

  function getPageContext(){
    var params = new URLSearchParams(window.location.search);
    var search = params.get("q") || params.get("query") || params.get("search") || "";
    var metaKeywords = document.querySelector('meta[name="keywords"]');
    var metaDescription = document.querySelector('meta[name="description"]');
    var category = container.getAttribute("data-category") || "";
    var keywords = [container.getAttribute("data-keywords") || "", metaKeywords ? metaKeywords.content : ""].join(" ").slice(0, 600);
    var pageContext = [search, document.title || "", metaDescription ? metaDescription.content : ""].join(" ").slice(0, 600);
    var state = container.getAttribute("data-state") || "";
    if (!state) {
      var geo = document.querySelector('meta[name="geo.region"]');
      if (geo) state = geo.content || "";
    }
    return { state: state.slice(0, 80), category: category.slice(0, 100), keywords: keywords, q: pageContext };
  }

  function buildFeedUrl(){
    var url = new URL(API);
    var context = getPageContext();
    if (context.state) url.searchParams.set("state", context.state);
    if (context.category) url.searchParams.set("category", context.category);
    if (context.keywords) url.searchParams.set("keywords", context.keywords);
    if (context.q) url.searchParams.set("q", context.q);
    return url.toString();
  }

  function clearRotation(){
    if (rotateTimer) { clearTimeout(rotateTimer); rotateTimer = null; }
  }

  function holdFor(ms){
    pauseUntil = Math.max(pauseUntil, Date.now() + ms);
    clearRotation();
    scheduleRotation();
  }

  function getDwellTime(ad){
    return ad && ad.animation_type && ad.animation_type !== "none" ? 25000 : 12000;
  }

  function scheduleRotation(){
    clearRotation();
    if (!isVisible || interactionActive || ads.length < 2) return;
    var dwell = getDwellTime(activeAd);
    var wait = Math.max(dwell, pauseUntil - Date.now());
    rotateTimer = setTimeout(function(){
      if (!isVisible || interactionActive || Date.now() < pauseUntil) { scheduleRotation(); return; }
      rotate();
    }, wait);
  }

  function noteViewable(){
    if (!isVisible || !activeAd || !activeAd.id || activeAd.id === "fallback" || trackedImpressions[activeAd.id] || viewableTimer) return;
    viewableTimer = setTimeout(function(){
      viewableTimer = null;
      if (isVisible && activeAd && !trackedImpressions[activeAd.id]) {
        trackedImpressions[activeAd.id] = true;
        track(activeAd.id, "impression");
      }
    }, 1000);
  }

  var style = document.createElement("style");
  style.textContent = [
    ".ggd-ad{position:relative;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#fff;box-shadow:0 6px 18px rgba(15,23,42,.1);transition:transform .25s ease,box-shadow .25s ease}",
    ".ggd-ad:hover{transform:translateY(-2px);box-shadow:0 10px 24px rgba(15,23,42,.15)}",
    ".ggd-ad-pulse{animation:ggdPulse 2.3s ease-in-out infinite;border-color:rgba(249,115,22,.5)}",
    "@keyframes ggdPulse{0%,100%{box-shadow:0 0 0 0 rgba(249,115,22,.35),0 8px 20px rgba(234,88,12,.2)}50%{box-shadow:0 0 0 7px rgba(249,115,22,0),0 12px 28px rgba(234,88,12,.38)}}",
    ".ggd-ad-img{width:100%;height:auto;max-height:320px;object-fit:contain;display:block;background:#f8fafc}",
    ".ggd-ad-body{padding:14px}",
    ".ggd-ad-title{font-size:16px;font-weight:800;margin:0 0 6px;color:#0f172a;line-height:1.3}",
    ".ggd-ad-desc{font-size:13px;color:#475569;line-height:1.45;margin:0 0 12px}",
    ".ggd-cta{display:block;background:linear-gradient(135deg,#f97316,#dc2626);color:#fff;padding:10px 14px;border-radius:8px;text-align:center;font-weight:800;font-size:13px;text-decoration:none;box-shadow:0 4px 12px rgba(220,38,38,.28)}",
    ".ggd-cta-pulse{animation:ggdCtaRip 1.9s ease-in-out infinite}",
    "@keyframes ggdCtaRip{0%,100%{transform:scale(1);box-shadow:0 0 0 0 rgba(249,115,22,.5)}50%{transform:scale(1.03);box-shadow:0 0 0 8px rgba(249,115,22,0)}}",
    ".ggd-foot{font-size:10px;color:#64748b;text-align:center;padding:6px;background:#f8fafc;border-top:1px solid #f1f5f9}",
    ".ggd-scratch-wrap{position:relative;min-height:220px;background:linear-gradient(135deg,#0f172a,#1e293b,#451a03);color:#fff;overflow:hidden;user-select:none}",
    ".ggd-scratch-under{padding:14px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:8px}",
    ".ggd-scratch-under img{max-height:110px;width:100%;object-fit:contain;border-radius:8px;background:rgba(0,0,0,.25)}",
    ".ggd-scratch-prize{width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid rgba(252,211,77,.6);background:rgba(245,158,11,.22);font-size:14px;font-weight:800;color:#fff}",
    ".ggd-scratch-canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair;z-index:2;transition:opacity .3s ease}",
    ".ggd-scratch-confetti{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3}",
    ".ggd-scratch-badge{position:absolute;left:50%;top:55%;transform:translate(-50%,-50%);z-index:2;pointer-events:none;background:rgba(15,23,42,.88);color:#fde68a;border:1px solid rgba(252,211,77,.7);padding:7px 14px;border-radius:999px;font-size:12px;font-weight:800;white-space:nowrap;animation:ggdBounce 1.2s infinite}",
    "@keyframes ggdBounce{0%,100%{transform:translate(-50%,-50%)}50%{transform:translate(-50%,-62%)}}",
    ".ggd-cube-stage{position:relative;height:230px;perspective:850px;overflow:hidden;touch-action:pan-y;cursor:grab;user-select:none;background:#f8fafc}",
    ".ggd-cube{position:relative;width:100%;height:100%;transform-style:preserve-3d}",
    ".ggd-cube-face{position:absolute;inset:10px;backface-visibility:hidden;border-radius:10px;border:1px solid #e2e8f0;background:#fff;box-shadow:0 8px 20px rgba(15,23,42,.12);padding:12px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;overflow:hidden}",
    ".ggd-cube-tip{position:absolute;bottom:8px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,.78);color:#fff;padding:4px 10px;border-radius:999px;font-size:10px;font-weight:700;pointer-events:none;white-space:nowrap}",
    ".ggd-rich-stage{position:relative;padding:14px;background:linear-gradient(135deg,#0f172a,#1e293b);color:#fff;overflow:hidden}",
    ".ggd-rich-glitter{background:linear-gradient(125deg,#1e1b4b,#581c87,#9d174d,#b45309);background-size:220% 220%;animation:ggdGlitter 5s ease infinite}",
    "@keyframes ggdGlitter{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}",
    ".ggd-rich-pill{display:inline-block;padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.16);color:#fde68a;font-size:10px;font-weight:800;letter-spacing:.04em;margin-bottom:8px}",
    ".ggd-rich-box{padding:10px;border-radius:9px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);margin:8px 0;font-size:12px;line-height:1.4}",
    ".ggd-rich-btn{display:inline-flex;align-items:center;justify-content:center;padding:8px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.18);color:#fff;font-size:12px;font-weight:800;cursor:pointer;margin:4px 4px 4px 0}",
    ".ggd-rich-btn:hover{background:rgba(255,255,255,.28)}"
  ].join("");
  document.head.appendChild(style);

  function safeUrl(u){
    if (typeof u !== "string") return "";
    var t = u.trim();
    return /^https?:\\/\\//i.test(t) ? t : "";
  }

  var trackedEvents = {};
  function track(adId, evt) {
    if (!adId || adId === "fallback") return;
    if (evt !== "click" && evt !== "cta_click") {
      var key = adId + ":" + evt;
      if (trackedEvents[key]) return;
      trackedEvents[key] = true;
    }
    var u = API + "?ad_id=" + encodeURIComponent(adId) + "&event=" + encodeURIComponent(evt);
    if (navigator.sendBeacon) {
      navigator.sendBeacon(u);
    } else {
      fetch(u, { method: "GET" }).catch(function(){});
    }
  }

  function openAd(ad) {
    var href = safeUrl(ad.target_url);
    if (!href) return;
    track(ad.id, "click");
    window.open(href, "_blank", "noopener,noreferrer");
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function appendCta(parent, ad, label) {
    var cta = el("a", "ggd-cta", label || "Learn More \\u2192");
    cta.href = safeUrl(ad.target_url) || "#";
    cta.target = "_blank";
    cta.rel = "noopener noreferrer";
    cta.addEventListener("click", function(e){
      e.stopPropagation();
      track(ad.id, "click");
    });
    parent.appendChild(cta);
    return cta;
  }

  function buildScratchCard(ad, card) {
    var wrap = el("div", "ggd-scratch-wrap");
    var under = el("div", "ggd-scratch-under");
    var imgSrc = safeUrl(ad.image_url);
    if (imgSrc) {
      var img = el("img");
      img.loading = "lazy";
      img.src = imgSrc;
      img.alt = ad.title || "Sponsored reward";
      under.appendChild(img);
    }
    under.appendChild(el("div", "ggd-ad-title", ad.title || ""));
    under.lastChild.style.color = "#fde68a";
    under.lastChild.style.fontSize = "13px";
    var meta = ad.creative_meta && typeof ad.creative_meta === "object" ? ad.creative_meta : {};
    var revealMsg = (typeof meta.reveal_message === "string" && meta.reveal_message.trim()) || ad.description || ad.title || "Special Offer Unlocked!";
    under.appendChild(el("div", "ggd-scratch-prize", revealMsg));
    var cta = appendCta(under, ad, "Claim Prize Now \\u2192");
    cta.style.width = "100%";
    cta.style.boxSizing = "border-box";
    wrap.appendChild(under);

    var foil = el("canvas", "ggd-scratch-canvas");
    var confetti = el("canvas", "ggd-scratch-confetti");
    var badge = el("div", "ggd-scratch-badge", "\\ud83d\\udc49 Swipe/Scratch here to reveal!");
    wrap.appendChild(foil);
    wrap.appendChild(confetti);
    wrap.appendChild(badge);
    card.appendChild(wrap);

    var revealed = false;
    var drawing = false;
    var lastPt = null;
    var moves = 0;
    var confettiRaf = 0;

    function drawFoil() {
      var w = Math.max(260, wrap.clientWidth || 300);
      var h = Math.max(220, wrap.clientHeight || 220);
      foil.width = w;
      foil.height = h;
      var ctx = foil.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      var g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "#d1d5db");
      g.addColorStop(0.5, "#e5e7eb");
      g.addColorStop(1, "#9ca3af");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      var hg = ctx.createLinearGradient(w * 0.1, 0, w * 0.9, h);
      hg.addColorStop(0.35, "rgba(255,255,255,0)");
      hg.addColorStop(0.5, "rgba(255,255,255,0.48)");
      hg.addColorStop(0.65, "rgba(255,255,255,0)");
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(17,24,39,0.72)";
      ctx.font = "800 13px system-ui,sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("\\ud83e\\ude99 SCRATCH TO UNBOX YOUR OFFER", w / 2, Math.round(h * 0.28));
    }

    function runConfetti() {
      var w = Math.max(260, wrap.clientWidth || 300);
      var h = Math.max(220, wrap.clientHeight || 220);
      confetti.width = w;
      confetti.height = h;
      var cctx = confetti.getContext("2d");
      if (!cctx) return;
      var cols = ["#f59e0b","#ef4444","#10b981","#3b82f6","#fde047","#ffffff"];
      var pts = [];
      for (var i = 0; i < 48; i++) {
        var ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
        var spd = 3 + Math.random() * 5;
        pts.push({ x: w * 0.5, y: h * 0.45, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 1, s: 5 + Math.random() * 4, c: cols[i % cols.length], a: 1 });
      }
      function step() {
        cctx.clearRect(0, 0, w, h);
        var alive = 0;
        for (var j = 0; j < pts.length; j++) {
          var p = pts[j];
          p.x += p.vx; p.y += p.vy; p.vy += 0.18; p.a -= 0.016;
          if (p.a <= 0.02 || p.y > h + 16) continue;
          alive++;
          cctx.globalAlpha = p.a;
          cctx.fillStyle = p.c;
          cctx.fillRect(p.x, p.y, p.s, p.s * 0.6);
        }
        if (alive > 0) confettiRaf = requestAnimationFrame(step);
        else cctx.clearRect(0, 0, w, h);
      }
      confettiRaf = requestAnimationFrame(step);
    }

    function scratch(cx, cy, start) {
      if (revealed) return;
      var ctx = foil.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      var r = foil.getBoundingClientRect();
      var x = (cx - r.left) * (foil.width / (r.width || 1));
      var y = (cy - r.top) * (foil.height / (r.height || 1));
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineWidth = 56;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (!start && lastPt) {
        ctx.beginPath();
        ctx.moveTo(lastPt.x, lastPt.y);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x, y, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      lastPt = { x: x, y: y };
    }

    function checkReveal() {
      if (revealed) return;
      var ctx = foil.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      var d = ctx.getImageData(0, 0, foil.width, foil.height).data;
      var clr = 0, tot = 0;
      for (var i = 3; i < d.length; i += 64) { tot++; if (d[i] < 32) clr++; }
      if (tot && (clr / tot) >= 0.4) {
        revealed = true;
        drawing = false;
        interactionActive = false;
        pauseUntil = Date.now() + 25000;
        foil.style.opacity = "0";
        foil.style.pointerEvents = "none";
        badge.style.display = "none";
        track(ad.id, "scratch_reveal");
        runConfetti();
        scheduleRotation();
      }
    }

    function getXY(ev) {
      if (ev.touches && ev.touches[0]) return [ev.touches[0].clientX, ev.touches[0].clientY];
      return [ev.clientX, ev.clientY];
    }

    function onStart(ev) {
      if (revealed) return;
      ev.preventDefault(); ev.stopPropagation();
      interactionActive = true;
      clearRotation();
      pauseUntil = Date.now() + 30000;
      badge.style.display = "none";
      drawing = true;
      var xy = getXY(ev);
      scratch(xy[0], xy[1], true);
      moves = 0;
    }
    function onMove(ev) {
      if (!drawing || revealed) return;
      ev.preventDefault(); ev.stopPropagation();
      pauseUntil = Date.now() + 30000;
      var xy = getXY(ev);
      scratch(xy[0], xy[1], false);
      if (++moves % 4 === 0) checkReveal();
    }
    function onEnd(ev) {
      if (!drawing) return;
      ev.preventDefault(); ev.stopPropagation();
      drawing = false; lastPt = null;
      checkReveal();
      if (!revealed) {
        interactionActive = false;
        pauseUntil = Date.now() + 25000;
        scheduleRotation();
      }
    }

    foil.addEventListener("pointerdown", onStart);
    foil.addEventListener("pointermove", onMove);
    foil.addEventListener("pointerup", onEnd);
    foil.addEventListener("pointercancel", onEnd);
    requestAnimationFrame(drawFoil);

    return function(){
      if (confettiRaf) cancelAnimationFrame(confettiRaf);
      foil.removeEventListener("pointerdown", onStart);
      foil.removeEventListener("pointermove", onMove);
      foil.removeEventListener("pointerup", onEnd);
      foil.removeEventListener("pointercancel", onEnd);
    };
  }

  function buildCube(ad, card) {
    var stage = el("div", "ggd-cube-stage");
    var cube = el("div", "ggd-cube");
    var imgSrc = safeUrl(ad.image_url);

    var f1 = el("div", "ggd-cube-face");
    if (imgSrc) {
      var im1 = el("img");
      im1.src = imgSrc; im1.alt = ad.title || ""; im1.style.maxHeight = "120px"; im1.style.width = "100%"; im1.style.objectFit = "contain";
      f1.appendChild(im1);
    }
    f1.appendChild(el("div", "ggd-ad-title", ad.title || ""));

    var f2 = el("div", "ggd-cube-face");
    f2.appendChild(el("div", "ggd-ad-title", ad.title || ""));
    f2.appendChild(el("div", "ggd-ad-desc", ad.description || "Tap to learn more"));

    var f3 = el("div", "ggd-cube-face");
    if (imgSrc) {
      var im3 = el("img");
      im3.src = imgSrc; im3.alt = ad.title || ""; im3.style.maxHeight = "175px"; im3.style.width = "100%"; im3.style.objectFit = "contain";
      f3.appendChild(im3);
    } else {
      f3.appendChild(el("div", "ggd-ad-title", ad.title || ""));
    }

    var f4 = el("div", "ggd-cube-face");
    f4.appendChild(el("div", "ggd-ad-title", ad.title || ""));
    var cbtn = el("span", "ggd-cta", "Visit Offer \\u2192");
    f4.appendChild(cbtn);

    var faces = [f1, f2, f3, f4];
    for (var i = 0; i < faces.length; i++) cube.appendChild(faces[i]);
    stage.appendChild(cube);
    stage.appendChild(el("div", "ggd-cube-tip", "\\ud83d\\udd79\\ufe0f Swipe to rotate 3D box"));
    card.appendChild(stage);

    var yaw = 0, vel = 0, dragging = false, lastX = 0, moved = 0, raf = 0;
    function layoutFaces() {
      var z = Math.max(100, Math.round(((stage.clientWidth || 300) - 20) / 2));
      for (var k = 0; k < faces.length; k++) {
        faces[k].style.transform = "rotateY(" + (k * 90) + "deg) translateZ(" + z + "px)";
      }
      cube.style.transform = "translateZ(-" + z + "px) rotateY(" + yaw.toFixed(2) + "deg)";
    }
    function loop() {
      if (!dragging) {
        if (Math.abs(vel) > 0.04) { yaw += vel; vel *= 0.94; }
        else { yaw += 0.25; }
        layoutFaces();
      }
      raf = requestAnimationFrame(loop);
    }
    function pDown(e) {
      dragging = true; moved = 0; vel = 0;
      lastX = e.clientX;
      interactionActive = true;
      clearRotation();
      pauseUntil = Date.now() + 30000;
      track(ad.id, "cube_interaction");
    }
    function pMove(e) {
      if (!dragging) return;
      var dx = e.clientX - lastX;
      lastX = e.clientX;
      moved += Math.abs(dx);
      yaw += dx * 0.5;
      vel = dx * 0.35;
      pauseUntil = Date.now() + 30000;
      layoutFaces();
    }
    function pUp() {
      dragging = false;
      interactionActive = false;
      pauseUntil = Date.now() + 25000;
      scheduleRotation();
    }

    stage.addEventListener("pointerdown", pDown);
    window.addEventListener("pointermove", pMove);
    window.addEventListener("pointerup", pUp);
    stage.addEventListener("click", function(e){
      if (moved > 6) { e.preventDefault(); e.stopPropagation(); moved = 0; }
      else { e.stopPropagation(); openAd(ad); }
    });
    raf = requestAnimationFrame(loop);

    return function(){
      if (raf) cancelAnimationFrame(raf);
      stage.removeEventListener("pointerdown", pDown);
      window.removeEventListener("pointermove", pMove);
      window.removeEventListener("pointerup", pUp);
    };
  }

  function buildRichMedia(ad, card, anim) {
    var meta = ad.creative_meta && typeof ad.creative_meta === "object" ? ad.creative_meta : {};
    var stage = el("div", "ggd-rich-stage" + (anim === "glitter_ad" ? " ggd-rich-glitter" : ""));
    var imgSrc = safeUrl(ad.image_url);
    var ctaText = (typeof meta.cta_label === "string" && meta.cta_label.trim()) || "Learn More";
    var badgeLabels = {
      glitter_ad: "GLITTER SHIMMER AD",
      swipe_deck: "SWIPE DECK",
      drag_drop: "INTERACTIVE OFFER DROP",
      shake_reveal: "SHAKE / TAP TO REVEAL",
      swipe_reveal: "BEFORE & AFTER SLIDER",
      spin_wheel: "SPIN THE WHEEL",
      tap_pop: "TAP & POP OFFER",
      parallax_3d: "3D PARALLAX",
      carousel_3d: "3D CAROUSEL",
      mini_game: "MINI-GAME OFFER",
      expandable_banner: "EXPANDABLE BANNER"
    };
    stage.appendChild(el("div", "ggd-rich-pill", badgeLabels[anim] || "INTERACTIVE AD"));
    if (imgSrc) {
      var img = el("img", "ggd-ad-img");
      img.loading = "lazy";
      img.src = imgSrc;
      img.alt = ad.title || "Sponsored advert";
      img.style.borderRadius = "8px";
      img.style.maxHeight = "160px";
      img.style.marginBottom = "10px";
      stage.appendChild(img);
    }
    var heading = el("h3", "ggd-ad-title", ad.title || "Sponsored offer");
    heading.style.color = "#ffffff";
    stage.appendChild(heading);

    var statusBox = el("div", "ggd-rich-box", ad.description || meta.reveal_message || "Interact below to preview this offer.");
    stage.appendChild(statusBox);

    if (anim === "swipe_deck" || anim === "carousel_3d") {
      var rawCards = Array.isArray(meta.cards) && meta.cards.length ? meta.cards : [{ title: ad.title || "Offer 1", subtitle: ad.description || "Exclusive deal" }, { title: "Limited Time Bonus", subtitle: "Tap CTA to claim" }];
      var cIdx = 0;
      function updateCard() {
        var cur = rawCards[cIdx % rawCards.length];
        statusBox.textContent = (cIdx + 1) + "/" + rawCards.length + ": " + String(cur.title || "") + (cur.subtitle ? " — " + String(cur.subtitle) : "");
      }
      updateCard();
      var prevBtn = el("button", "ggd-rich-btn", "\\u2190 Prev");
      prevBtn.type = "button";
      var nextBtn = el("button", "ggd-rich-btn", "Next \\u2192");
      nextBtn.type = "button";
      prevBtn.addEventListener("click", function(e){ e.stopPropagation(); cIdx = (cIdx - 1 + rawCards.length) % rawCards.length; updateCard(); track(ad.id, anim === "carousel_3d" ? "carousel_spin" : "swipe"); });
      nextBtn.addEventListener("click", function(e){ e.stopPropagation(); cIdx = (cIdx + 1) % rawCards.length; updateCard(); track(ad.id, anim === "carousel_3d" ? "carousel_spin" : "swipe"); });
      stage.appendChild(prevBtn);
      stage.appendChild(nextBtn);
    } else if (anim === "swipe_reveal") {
      var range = el("input");
      range.type = "range"; range.min = "0"; range.max = "100"; range.value = "50";
      range.style.width = "100%";
      range.style.margin = "8px 0";
      var bLbl = (meta.before_label || "Before") + " vs " + (meta.after_label || "After");
      statusBox.textContent = bLbl + " — 50%";
      range.addEventListener("input", function(){ statusBox.textContent = bLbl + " — " + range.value + "%"; track(ad.id, "reveal"); });
      stage.appendChild(range);
    } else if (anim === "spin_wheel") {
      var prizes = Array.isArray(meta.wheel_prizes) && meta.wheel_prizes.length >= 2 ? meta.wheel_prizes : ["10% OFF", "VIP Gift", "Free Bonus", "20% OFF"];
      var spinBtn = el("button", "ggd-rich-btn", "Spin Wheel to Win");
      spinBtn.type = "button";
      spinBtn.addEventListener("click", function(e){
        e.stopPropagation();
        var won = prizes[Math.floor(Math.random() * prizes.length)];
        statusBox.textContent = "Result unlocked: " + String(won);
        track(ad.id, "wheel_spin");
      });
      stage.appendChild(spinBtn);
    } else if (anim === "tap_pop") {
      var pops = 0;
      for (var p = 0; p < 3; p++) {
        (function(num){
          var popBtn = el("button", "ggd-rich-btn", "Pop #" + num);
          popBtn.type = "button";
          popBtn.addEventListener("click", function(e){
            e.stopPropagation();
            if (popBtn.disabled) return;
            popBtn.disabled = true; popBtn.style.opacity = "0.45"; pops++;
            statusBox.textContent = pops >= 3 ? (meta.reveal_message || "All offers popped & unlocked!") : ("Popped " + pops + "/3 bubbles!");
            track(ad.id, "tap_pop");
          });
          stage.appendChild(popBtn);
        })(p + 1);
      }
    } else if (anim === "mini_game") {
      var score = 0;
      var goal = Number(meta.game_goal) || 3;
      var hitBtn = el("button", "ggd-rich-btn", "Catch Offer Star (0/" + goal + ")");
      hitBtn.type = "button";
      hitBtn.addEventListener("click", function(e){
        e.stopPropagation();
        if (score === 0) track(ad.id, "game_start");
        score++;
        if (score >= goal) {
          hitBtn.textContent = meta.game_reward_label || "Reward Unlocked!";
          statusBox.textContent = meta.reveal_message || "Challenge complete! Claim your reward below.";
          track(ad.id, "game_complete");
        } else {
          hitBtn.textContent = "Catch Offer Star (" + score + "/" + goal + ")";
        }
      });
      stage.appendChild(hitBtn);
    } else if (anim === "expandable_banner") {
      var expBox = el("div", "ggd-rich-box", (meta.expanded_headline ? meta.expanded_headline + " — " : "") + (meta.expanded_body || ad.description || "Expanded campaign offer details."));
      expBox.style.display = "none";
      var expBtn = el("button", "ggd-rich-btn", "Expand Offer Details");
      expBtn.type = "button";
      expBtn.addEventListener("click", function(e){
        e.stopPropagation();
        var openNow = expBox.style.display === "none";
        expBox.style.display = openNow ? "block" : "none";
        expBtn.textContent = openNow ? "Close" : "Expand Offer Details";
        track(ad.id, openNow ? "expand" : "collapse");
      });
      stage.appendChild(expBox);
      stage.appendChild(expBtn);
    } else {
      var triggerLabel = anim === "glitter_ad" ? "Sparkle Shimmer" : (anim === "drag_drop" ? (meta.drag_prompt || "Drop Offer Token") : "Reveal Offer");
      var trigBtn = el("button", "ggd-rich-btn", triggerLabel);
      trigBtn.type = "button";
      trigBtn.addEventListener("click", function(e){
        e.stopPropagation();
        statusBox.textContent = meta.reveal_message || ad.description || "Offer unlocked!";
        var evtMap = { glitter_ad: "glitter_spark", drag_drop: "drag_drop", shake_reveal: "reveal", parallax_3d: "parallax_move" };
        track(ad.id, evtMap[anim] || "reveal");
      });
      stage.appendChild(trigBtn);
    }

    appendCta(stage, ad, ctaText + " \\u2192");
    card.appendChild(stage);
    return function(){};
  }

  function render(ad) {
    if (activeCleanup) { activeCleanup(); activeCleanup = null; }
    container.innerHTML = "";
    activeAd = ad;
    var anim = ad.animation_type || "none";
    var card = el("div", "ggd-ad" + (anim === "pulse_glow" ? " ggd-ad-pulse" : ""));

    if (anim === "scratch_reveal") {
      activeCleanup = buildScratchCard(ad, card);
    } else if (anim === "cube_3d") {
      activeCleanup = buildCube(ad, card);
    } else if (anim !== "none" && anim !== "pulse_glow") {
      activeCleanup = buildRichMedia(ad, card, anim);
    } else {
      card.style.cursor = "pointer";
      var imgSrc = safeUrl(ad.image_url);
      if (imgSrc) {
        var img = el("img", "ggd-ad-img");
        img.loading = "lazy";
        img.src = imgSrc;
        img.alt = ad.title || "Sponsored advert";
        card.appendChild(img);
      }
      var body = el("div", "ggd-ad-body");
      body.appendChild(el("h3", "ggd-ad-title", ad.title || ""));
      if (ad.description) body.appendChild(el("p", "ggd-ad-desc", ad.description));
      appendCta(body, ad, anim === "pulse_glow" ? "Explore Offer \\u2192" : "Learn More \\u2192");
      card.appendChild(body);
      card.addEventListener("click", function(){ openAd(ad); });
    }

    card.appendChild(el("div", "ggd-foot", "Powered by GGD AD NETWORK"));
    container.appendChild(card);
    noteViewable();
  }

  function rotate() {
    if (!isVisible || !ads.length) return;
    render(ads[idx % ads.length]);
    idx = (idx + 1) % ads.length;
    scheduleRotation();
  }

  function fetchAds(){
    if (fetched || fetching || !isVisible) return;
    fetching = true;
    fetch(buildFeedUrl())
      .then(function(r){ if (!r.ok) throw new Error("Ad request failed"); return r.json(); })
      .then(function(d){
        fetched = true;
        ads = (d.ads || []).slice();
        if (isVisible && ads.length) rotate();
      })
      .catch(function(e){ console.error("GGD Ad Network error:", e); })
      .finally(function(){ fetching = false; });
  }

  function setVisible(visible){
    if (isVisible === visible) return;
    isVisible = visible;
    if (!visible) {
      clearRotation();
      if (viewableTimer) { clearTimeout(viewableTimer); viewableTimer = null; }
      return;
    }
    if (ads.length && !activeAd) rotate();
    else if (activeAd) { noteViewable(); scheduleRotation(); }
    fetchAds();
  }

  container.addEventListener("pointerenter", function(){ holdFor(10000); });
  container.addEventListener("pointerdown", function(){ interactionActive = true; clearRotation(); });
  container.addEventListener("pointermove", function(){ if (interactionActive) holdFor(30000); });
  container.addEventListener("pointerleave", function(){
    interactionActive = false;
    holdFor(10000);
  });
  container.addEventListener("focusin", function(){ interactionActive = true; clearRotation(); });
  container.addEventListener("focusout", function(){ interactionActive = false; holdFor(15000); });
  window.addEventListener("pointerup", function(){
    if (!interactionActive) return;
    interactionActive = false;
    holdFor(25000);
  });
  window.addEventListener("pointercancel", function(){
    if (!interactionActive) return;
    interactionActive = false;
    holdFor(15000);
  });

  if ("IntersectionObserver" in window) {
    var observer = new IntersectionObserver(function(entries){
      entries.forEach(function(entry){ setVisible(entry.isIntersecting && entry.intersectionRatio >= 0.5); });
    }, { threshold: [0, 0.5] });
    observer.observe(container);
  } else {
    setVisible(true);
  }
})();
</script>`;

    setRotatorCode(rotatorHtml);
    toast.success("Embed code generated! Includes interactive scratch cards, 3D cubes & pulse banners.");
  };

  const copyRotatorCode = () => {
    navigator.clipboard.writeText(rotatorCode);
    toast.success("Embed code copied!");
  };

  const previewRotator = () => {
    const w = window.open('', '_blank');
    if (w) { w.document.write(`<!DOCTYPE html><html><body>${rotatorCode}</body></html>`); }
  };

  const getDaysRemaining = (expiresAt: string) => {
    const end = new Date(expiresAt);
    const now = new Date();
    return Math.max(0, Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
  };

  return (
    <div className="space-y-6">
      {/* Live Ad Preview */}
      <Card className="shadow-xl border-0 bg-white/80 backdrop-blur">
        <CardHeader className="text-center pb-6">
          <CardTitle className="text-2xl font-bold bg-gradient-to-r from-orange-600 to-red-600 bg-clip-text text-transparent">
            🌐 Live Ad Display
          </CardTitle>
          <p className="text-gray-600 mt-2">Showing active ads from the network</p>
        </CardHeader>
        <CardContent>
          <AdDisplayPreview />
        </CardContent>
      </Card>

      {/* Dashboard */}
      <Card className="shadow-xl border-0 bg-white/80 backdrop-blur">
        <CardHeader className="text-center pb-6">
          <CardTitle className="text-2xl font-bold bg-gradient-to-r from-orange-600 to-red-600 bg-clip-text text-transparent">
            📊 Your Ad Dashboard
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <Card className="p-3 bg-gradient-to-r from-blue-50 to-blue-100">
              <div className="text-center">
                <BarChart3 className="h-6 w-6 text-blue-600 mx-auto mb-2" />
                <div className="text-xl font-bold text-blue-700">{ads.length}</div>
                <div className="text-xs text-blue-600">Total Ads</div>
              </div>
            </Card>
            <Card className="p-3 bg-gradient-to-r from-green-50 to-green-100">
              <div className="text-center">
                <Calendar className="h-6 w-6 text-green-600 mx-auto mb-2" />
                <div className="text-xl font-bold text-green-700">{ads.filter(ad => ad.is_active).length}</div>
                <div className="text-xs text-green-600">Active Ads</div>
              </div>
            </Card>
            <Card className="p-3 bg-gradient-to-r from-purple-50 to-purple-100">
              <div className="text-center">
                <Eye className="h-6 w-6 text-purple-600 mx-auto mb-2" />
                <div className="text-xl font-bold text-purple-700">{ads.reduce((s, a) => s + (a.impressions || 0), 0)}</div>
                <div className="text-xs text-purple-600">Total Views</div>
              </div>
            </Card>
            <Card className="p-3 bg-gradient-to-r from-orange-50 to-orange-100">
              <div className="text-center">
                <CreditCard className="h-6 w-6 text-orange-600 mx-auto mb-2" />
                <div className="text-xl font-bold text-orange-700">{ads.reduce((s, a) => s + (a.clicks || 0), 0)}</div>
                <div className="text-xs text-orange-600">Total Clicks</div>
              </div>
            </Card>
          </div>

          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
            <h3 className="text-lg font-semibold">Your Ad Campaigns</h3>
            <div className="flex items-center gap-2">
              <Button onClick={() => setLinkGenOpen(true)} variant="outline" className="border-orange-500/40 text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950/30 font-semibold">
                <Sparkles className="mr-2 h-4 w-4 text-orange-500" />
                Marketing Link Generator
              </Button>
              <Button onClick={() => setIsCreating(true)} className="bg-gradient-to-r from-orange-600 to-red-600 font-semibold">
                <Plus className="mr-2 h-4 w-4" />
                Create New Ad
              </Button>
            </div>
          </div>

          {isCreating && (
            <AdCreationForm submitting={submittingAd} onAdCreated={handlePayment} onCancel={() => setIsCreating(false)} />
          )}

          <div className="grid gap-4">
            {ads.map((ad) => (
              <Card key={ad.id} className={`p-4 ${ad.is_active ? 'border-green-200 bg-green-50' : 'border-gray-200 opacity-60'}`}>
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <h4 className="font-semibold text-lg">{ad.title}</h4>
                      <span className={`px-2 py-1 rounded text-xs ${ad.is_active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                        {ad.is_active ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </div>
                    <p className="text-gray-600 text-sm mb-2">{ad.description}</p>
                    <p className="text-xs text-gray-500 mb-2">Target: {ad.target_url}</p>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs text-gray-500">
                      <span>👁️ {ad.impressions || 0} views</span>
                      <span>🖱️ {ad.clicks || 0} clicks</span>
                      {ad.expires_at && (
                        <span className={getDaysRemaining(ad.expires_at) > 0 ? 'text-green-600' : 'text-red-600'}>
                          {getDaysRemaining(ad.expires_at) > 0 ? `${getDaysRemaining(ad.expires_at)} days left` : 'Expired'}
                        </span>
                      )}
                    </div>
                  </div>
                  {ad.image_url && (
                    <img loading="lazy" src={ad.image_url} alt={ad.title} className="w-16 h-16 object-cover rounded ml-4" />
                  )}
                  <div className="flex gap-2 ml-4">
                    <Button onClick={() => setEditingAd(ad)} variant="outline" size="sm">
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button onClick={() => handleDeleteAd(ad.id)} variant="outline" size="sm" className="text-red-600">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
            {ads.length === 0 && (
              <div className="text-center py-12 text-gray-500">
                <RotateCcw className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p className="text-lg">No ad campaigns yet</p>
                <p className="text-sm">Create your first campaign to start advertising!</p>
              </div>
            )}
          </div>

          <Button
            onClick={generateRotatorCode}
            className="w-full h-12 text-lg font-medium bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-700 hover:to-red-700"
          >
            <Code className="mr-2 h-5 w-5" />
            Generate Ad Network Embed Code
          </Button>
        </CardContent>
      </Card>

      {/* Edit Ad Modal */}
      {editingAd && (
        <Card className="shadow-xl border-0 bg-white/80 backdrop-blur">
          <CardHeader><CardTitle className="text-xl font-bold">Edit Ad Campaign</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>Ad Title *</Label>
              <Input value={editingAd.title} onChange={(e) => setEditingAd({ ...editingAd, title: e.target.value })} />
            </div>
            <div>
              <Label>Target URL *</Label>
              <Input value={editingAd.target_url} onChange={(e) => setEditingAd({ ...editingAd, target_url: e.target.value })} />
            </div>
            <div>
              <Label>Description</Label>
              <Textarea value={editingAd.description || ''} onChange={(e) => setEditingAd({ ...editingAd, description: e.target.value })} rows={3} />
            </div>
            <div>
              <Label>Ad Image</Label>
              <input type="file" id="editAdImage" accept="image/*" onChange={handleImageUpload} className="hidden" />
              <Button variant="outline" onClick={() => document.getElementById('editAdImage')?.click()} className="w-full mt-1">
                <Upload className="mr-2 h-4 w-4" />{editingAd.image_url ? 'Change Image' : 'Upload Image'}
              </Button>
              {editingAd.image_url && <img loading="lazy" src={editingAd.image_url} alt="Preview" className="max-w-32 h-32 object-cover rounded mx-auto mt-3" />}
            </div>
            <RichMediaFormatConfigurator
              compact
              enabledFormats={enabledFormats}
              animationType={normalizeAdAnimationType(editingAd.animation_type)}
              creativeMeta={
                editingAd.creative_meta && typeof editingAd.creative_meta === 'object'
                  ? editingAd.creative_meta
                  : {}
              }
              previewAd={{
                id: editingAd.id,
                title: editingAd.title || 'Campaign Preview',
                description: editingAd.description || '',
                image_url: editingAd.image_url || null,
              }}
              onChangeAnimationType={(animation_type) => setEditingAd({ ...editingAd, animation_type })}
              onChangeCreativeMeta={(creative_meta) => setEditingAd({ ...editingAd, creative_meta })}
            />
            <div className="flex items-center space-x-2">
              <Switch checked={editingAd.is_active} onCheckedChange={(checked) => setEditingAd({ ...editingAd, is_active: checked })} />
              <Label>Active</Label>
            </div>
            <div className="flex gap-4">
              <Button onClick={handleUpdateAd} className="flex-1 bg-gradient-to-r from-blue-600 to-blue-700">Update Ad</Button>
              <Button onClick={() => setEditingAd(null)} variant="outline" className="flex-1">Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Embed Code Output */}
      {rotatorCode && (
        <Card className="shadow-xl border-0 bg-white/80 backdrop-blur">
          <CardHeader><CardTitle className="text-xl font-bold">GGD Ad Network Embed Code</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="bg-blue-50 p-4 rounded-lg">
              <p className="text-sm text-blue-800 mb-2">
                <strong>Instructions:</strong> Copy this code and paste it on any website. It will automatically fetch and display live ads from the GGD Ad Network.
              </p>
              <p className="text-xs text-blue-700">Ads rotate every 8 seconds with impression & click tracking.</p>
            </div>
            <div className="flex gap-4">
              <Button onClick={copyRotatorCode} className="flex-1"><Code className="mr-2 h-4 w-4" />Copy Embed Code</Button>
              <Button onClick={previewRotator} variant="outline" className="flex-1"><Eye className="mr-2 h-4 w-4" />Preview</Button>
            </div>
            <div className="bg-gray-100 p-4 rounded-lg max-h-60 overflow-y-auto">
              <pre className="text-sm text-gray-700 whitespace-pre-wrap">{rotatorCode}</pre>
            </div>
          </CardContent>
        </Card>
      )}

      <MarketingLinkGeneratorModal
        open={linkGenOpen}
        onOpenChange={setLinkGenOpen}
      />
    </div>
  );
};

export default AdRotator;
