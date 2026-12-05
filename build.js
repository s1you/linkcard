/**
 * Linkbio - Static Site Generator (build.js)
 * 
 * 外部依存関係ゼロ（Node.js標準のfsとpathのみ）で動作します。
 * GitHub Actions および ローカル環境の両方で高速かつ安全に静的HTMLを生成します。
 */

const fs = require('fs');
const path = require('path');

// ルートパス
const ROOT_DIR = __dirname;
const CONFIG_PATH = path.join(ROOT_DIR, 'config.js');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const TEMPLATE_PROFILE_PATH = path.join(ROOT_DIR, 'template.html');
const TEMPLATE_NEWS_PATH = path.join(ROOT_DIR, 'template-news.html');
const TEMPLATE_INDEX_PATH = path.join(ROOT_DIR, 'template-index.html');
const TEMPLATE_404_PATH = path.join(ROOT_DIR, '404.html');

/**
 * HTML特殊文字のエスケープ（XSS対策）
 */
function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 危険なURLスキームの検証とサニタイズ（URLインジェクション対策）
 */
function sanitizeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '#';
  const trimmed = rawUrl.trim();
  // 許可するプロトコル: https, http, mailto, tel
  if (/^(https?:\/\/|mailto:|tel:)/i.test(trimmed)) {
    return trimmed;
  }
  // 相対パスの場合は安全とみなす
  if (/^(\.|\/|[a-zA-Z0-9_-])/i.test(trimmed) && !trimmed.toLowerCase().includes('javascript:') && !trimmed.toLowerCase().includes('data:') && !trimmed.toLowerCase().includes('vbscript:')) {
    return trimmed;
  }
  console.warn(`[Security Warning] Blocked potentially unsafe URL: ${rawUrl}`);
  return '#';
}

/**
 * 画像などの相対パスを解決するヘルパー
 */
function resolveAssetPath(src, relativeRoot) {
  if (!src || typeof src !== 'string') return '';
  if (src.startsWith('http://') || src.startsWith('https://')) {
    return src;
  }
  return relativeRoot + src.replace(/^\/+/, '');
}

/**
 * ニュース記事用の配信日時フォーマット
 */
function formatNewsDate(date) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return `${yyyy}/${mm}/${dd} ${hh}:${mi} 配信`;
}

/**
 * ディレクトリを再帰的にコピーするヘルパー
 */
function copyDirSync(src, dest) {
  if (!fs.existsSync(src)) return;
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * メインビルド処理
 */
function build() {
  const startTime = Date.now();
  const buildDate = new Date();
  console.log('----------------------------------------------------');
  console.log('🚀 Linkbio: 静的サイト生成を開始します...');
  console.log('----------------------------------------------------');

  // 1. 設定ファイルの読み込み
  if (!fs.existsSync(CONFIG_PATH)) {
    console.error(`❌ エラー: 設定ファイルが見つかりません: ${CONFIG_PATH}`);
    process.exit(1);
  }

  // キャッシュをクリアして読み込み
  delete require.cache[require.resolve(CONFIG_PATH)];
  const config = require(CONFIG_PATH);

  if (!config.pages || Object.keys(config.pages).length === 0) {
    console.error('❌ エラー: config.js 内に pages が定義されていません。');
    process.exit(1);
  }

  // 2. テンプレートファイルの読み込み
  const templateProfile = fs.readFileSync(TEMPLATE_PROFILE_PATH, 'utf-8');
  const templateNews = fs.existsSync(TEMPLATE_NEWS_PATH) ? fs.readFileSync(TEMPLATE_NEWS_PATH, 'utf-8') : '';
  const templateIndex = fs.readFileSync(TEMPLATE_INDEX_PATH, 'utf-8');
  const template404 = fs.existsSync(TEMPLATE_404_PATH) ? fs.readFileSync(TEMPLATE_404_PATH, 'utf-8') : '';

  // 3. dist ディレクトリの初期化
  if (fs.existsSync(DIST_DIR)) {
    fs.rmSync(DIST_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(DIST_DIR, { recursive: true });

  // 4. 静的アセットのコピー (assets, images)
  const assetsSrc = path.join(ROOT_DIR, 'assets');
  const imagesSrc = path.join(ROOT_DIR, 'images');
  if (fs.existsSync(assetsSrc)) {
    copyDirSync(assetsSrc, path.join(DIST_DIR, 'assets'));
  }
  if (fs.existsSync(imagesSrc)) {
    copyDirSync(imagesSrc, path.join(DIST_DIR, 'images'));
  }

  // 5. GitHub Pages用 .nojekyll の作成（Jekyllによるファイル除外を防止）
  fs.writeFileSync(path.join(DIST_DIR, '.nojekyll'), '', 'utf-8');

  // サイト基本情報の整理
  const siteUrl = (config.site && config.site.url) ? config.site.url.replace(/\/+$/, '') : '';
  const siteTitle = escapeHtml((config.site && config.site.defaultTitle) || 'Linkbio');
  const siteDescription = escapeHtml((config.site && config.site.defaultDescription) || 'プロフィールリンク集');
  const defaultTheme = ((config.site && config.site.defaultTheme) || 'card').toLowerCase();

  // 全画面クリック遷移設定の取得
  const globalClickAnywhere = (config.site && config.site.clickAnywhere) || {};
  const defaultClickAnywhereUrl = globalClickAnywhere.url || (config.urls && config.urls.tkl) || '';
  const isGlobalClickAnywhereEnabled = globalClickAnywhere.enabled !== false && !!defaultClickAnywhereUrl;

  /**
   * ページごとの全画面クリック遷移先URLを解決
   */
  function resolveClickAnywhereUrl(page) {
    const setting = page && page.clickAnywhere;
    if (setting === false) return '';
    if (typeof setting === 'string') {
      const safe = sanitizeUrl(setting);
      return safe === '#' ? '' : safe;
    }
    if (setting && typeof setting === 'object') {
      if (setting.enabled === false) return '';
      const safe = sanitizeUrl(setting.url || defaultClickAnywhereUrl);
      return safe === '#' ? '' : safe;
    }
    if (!isGlobalClickAnywhereEnabled) return '';
    const safe = sanitizeUrl(defaultClickAnywhereUrl);
    return safe === '#' ? '' : safe;
  }

  // 解析タグの生成
  let analyticsTag = '';
  if (config.analytics && config.analytics.provider === 'goatcounter' && config.analytics.goatCounterCode) {
    const code = escapeHtml(config.analytics.goatCounterCode.trim());
    analyticsTag = `<script data-goatcounter="https://${code}.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>`;
  }

  // 6. 各プロフィールページの生成
  const profileKeys = Object.keys(config.pages);
  console.log(`📄 検出されたプロフィール数: ${profileKeys.length}`);

  for (const pageKey of profileKeys) {
    // スラッグ名の検証（安全なディレクトリ名かチェック）
    if (!/^[a-zA-Z0-9_\-]+$/.test(pageKey)) {
      console.warn(`⚠️ 警告: プロフィールID "${pageKey}" に無効な文字が含まれています。英数字・ハイフン・アンダースコアを使用してください。`);
      continue;
    }

    const page = config.pages[pageKey];
    const pageDir = path.join(DIST_DIR, pageKey);
    fs.mkdirSync(pageDir, { recursive: true });

    const relativeRoot = '../'; // /pageKey/ からの相対ルートパス
    const name = escapeHtml(page.name || pageKey);
    const bioText = page.bio ? escapeHtml(page.bio) : '';
    const bioHtml = bioText ? `<p class="profile-bio">${bioText}</p>` : '';
    const pageTheme = ((page.theme || defaultTheme) || 'card').toLowerCase();

    // 全画面クリック遷移属性
    const clickAnywhereUrl = resolveClickAnywhereUrl(page);
    const clickAnywhereAttr = clickAnywhereUrl
      ? `data-click-anywhere-url="${escapeHtml(clickAnywhereUrl)}"`
      : '';

    // プロフィール画像の解決
    const profileImageSrc = resolveAssetPath(page.profileImage || 'images/profile/default.png', relativeRoot);

    // OGP 画像の完全URL生成（SNSクローラー用）
    let ogImageUrl = (page.og && page.og.image) || (config.site && config.site.defaultOgImage) || page.profileImage || '';
    if (ogImageUrl && !ogImageUrl.startsWith('http://') && !ogImageUrl.startsWith('https://') && siteUrl) {
      ogImageUrl = siteUrl + '/' + ogImageUrl.replace(/^\/+/, '');
    }

    const ogTitle = escapeHtml((page.og && page.og.title) || page.name || siteTitle);
    const ogDescription = escapeHtml((page.og && page.og.description) || page.bio || siteDescription);
    const canonicalUrl = siteUrl ? `${siteUrl}/${pageKey}/` : `./`;

    const links = Array.isArray(page.links) ? page.links : [];
    let outputHtml = '';

    if (pageTheme === 'news' && templateNews) {
      // ================================================================
      // ネットニュース風デザイン (template-news.html)
      // ================================================================
      const newsOpt = page.news || {};
      const newsMediaName = escapeHtml(newsOpt.mediaName || 'トレンド速報ニュース');
      const newsSourceName = escapeHtml(newsOpt.sourceName || `${newsOpt.mediaName || 'トレンド速報ニュース'} 編集部`);
      const newsCategory = escapeHtml(newsOpt.category || 'SNSトレンド');
      const newsPublishedAt = escapeHtml(newsOpt.publishedAt || formatNewsDate(buildDate));
      const newsCommentCount = escapeHtml(String(newsOpt.commentCount || '1,284'));

      const primaryLinkUrl = sanitizeUrl(
        (links[0] && links[0].url) || clickAnywhereUrl || defaultClickAnywhereUrl || '#'
      );

      const rawHeroImg =
        newsOpt.heroImage ||
        (links[0] && links[0].image) ||
        (page.og && page.og.image) ||
        'images/links/default.png';
      const newsHeroImageSrc = resolveAssetPath(rawHeroImg, relativeRoot);
      const newsHeroCaption = escapeHtml(
        newsOpt.heroCaption ||
        (links[0] && links[0].description) ||
        'SNSで拡散され注目を集めている関連画像（タップして詳細・続きを表示）'
      );

      // 記事本文の生成（配列 or 文字列 or bio or デフォルト速報文）
      let paragraphs = [];
      if (Array.isArray(newsOpt.body) && newsOpt.body.length > 0) {
        paragraphs = newsOpt.body.filter((p) => typeof p === 'string' && p.trim());
      } else if (typeof newsOpt.body === 'string' && newsOpt.body.trim()) {
        paragraphs = newsOpt.body.split(/\n+/).filter((p) => p.trim());
      } else if (page.bio && page.bio.trim()) {
        paragraphs = page.bio.split(/\n+/).filter((p) => p.trim());
      } else {
        paragraphs = [
          'SNSを中心に大きな反響を呼んでいる本件について、関連する詳細情報や映像が急速に拡散され注目を集めています。',
          '現在も多くのユーザーから驚きの声や議論が相次いでおり、詳しい経緯や全容については下記の詳細ページにて公開されています…'
        ];
      }

      const newsBodyHtml = paragraphs
        .map((para, idx) => {
          const isLast = idx === paragraphs.length - 1;
          const cls = isLast ? ' class="news-body-fade"' : '';
          return `<p${cls}>${escapeHtml(para)}</p>`;
        })
        .join('\n          ');

      const newsCtaLabel = escapeHtml(
        newsOpt.ctaLabel || (links[0] && links[0].title) || '記事の続きを読む・詳細を見る'
      );

      // 記事内の関連リンクカード (page.links)
      let newsLinksSectionHtml = '';
      if (links.length > 0) {
        const itemsHtml = links
          .map((link, idx) => {
            const linkTitle = escapeHtml(link.title || `関連リンク ${idx + 1}`);
            const safeUrl = sanitizeUrl(link.url || primaryLinkUrl);
            const thumbSrc = resolveAssetPath(link.image || rawHeroImg, relativeRoot);
            const desc = link.description
              ? escapeHtml(link.description)
              : '詳細ページへ移動して内容を確認';
            return `
            <a href="${escapeHtml(safeUrl)}" class="news-related-card link-card" data-link-title="${linkTitle}" data-link-url="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">
              <img src="${escapeHtml(thumbSrc)}" alt="${linkTitle}" class="news-related-thumb" loading="lazy" width="160" height="90">
              <div class="news-related-text">
                <span class="news-related-title">${linkTitle}</span>
                <span class="news-related-desc">${desc}</span>
              </div>
            </a>`;
          })
          .join('\n');

        newsLinksSectionHtml = `
        <div class="news-related-links">
          <h2 class="news-related-heading">関連リンク・詳細</h2>
          <div class="news-related-list">
            ${itemsHtml}
          </div>
        </div>`;
      }

      // 関連タグ
      const tags = Array.isArray(newsOpt.tags) && newsOpt.tags.length > 0
        ? newsOpt.tags
        : ['速報', 'SNS話題', 'トレンド', '注目記事'];
      const newsTagsHtml = tags
        .map((tag) => `<span class="news-tag-chip">#${escapeHtml(String(tag).replace(/^#/, ''))}</span>`)
        .join('\n          ');

      // コメント風リスト
      const defaultComments = [
        { author: '匿名ユーザー', time: '12分前', text: 'トレンドから来たけど予想以上の展開で驚いた…続き見てくる。' },
        { author: 'ニュース読者', time: '28分前', text: 'さっきSNSでも話題になってたやつだ。詳細まとまってて分かりやすい。' },
        { author: '名無しさん', time: '1時間前', text: 'これは拡散されるのも納得。気になってすぐ確認してしまった。' },
      ];
      const comments = Array.isArray(newsOpt.comments) && newsOpt.comments.length > 0
        ? newsOpt.comments
        : defaultComments;
      const newsCommentsHtml = comments
        .map((c) => `
          <div class="news-comment-item">
            <div class="news-comment-meta">
              <span class="news-comment-author">${escapeHtml(c.author || '匿名ユーザー')}</span>
              <span>${escapeHtml(c.time || '数分前')}</span>
            </div>
            <p class="news-comment-body">${escapeHtml(c.text || '')}</p>
          </div>`)
        .join('\n');

      // アクセスランキング（他ページから自動生成 or newsOpt.ranking）
      let rankingItems = [];
      if (Array.isArray(newsOpt.ranking) && newsOpt.ranking.length > 0) {
        rankingItems = newsOpt.ranking;
      } else {
        const otherKeys = profileKeys.filter((k) => k !== pageKey).slice(0, 5);
        rankingItems = otherKeys.map((k, idx) => ({
          title: config.pages[k].name || k,
          meta: `${(5 - idx) * 18 + 12}分前 ・ 話題`,
        }));
        if (rankingItems.length === 0) {
          rankingItems = [
            { title: 'SNSで急上昇中の注目トピックまとめ', meta: '15分前 ・ 速報' },
            { title: '現在拡散されている話題の映像と反響', meta: '42分前 ・ トレンド' },
            { title: 'ネット上で議論が白熱している最新ニュース', meta: '1時間前 ・ 話題' },
          ];
        }
      }
      const newsRankingHtml = rankingItems
        .map((item, idx) => `
          <li class="news-ranking-item">
            <span class="news-rank-num">${idx + 1}</span>
            <div class="news-rank-content">
              <span class="news-rank-title">${escapeHtml(typeof item === 'string' ? item : (item.title || ''))}</span>
              <span class="news-rank-meta">${escapeHtml(typeof item === 'string' ? '話題の記事' : (item.meta || '話題の記事'))}</span>
            </div>
          </li>`)
        .join('\n');

      outputHtml = templateNews
        .replace(/{{pageTitle}}/g, `${name} - ${newsMediaName}`)
        .replace(/{{pageDescription}}/g, ogDescription)
        .replace(/{{canonicalUrl}}/g, escapeHtml(canonicalUrl))
        .replace(/{{siteTitle}}/g, siteTitle)
        .replace(/{{ogTitle}}/g, ogTitle)
        .replace(/{{ogDescription}}/g, ogDescription)
        .replace(/{{ogImage}}/g, escapeHtml(ogImageUrl))
        .replace(/{{relativeRoot}}/g, relativeRoot)
        .replace(/{{analyticsTag}}/g, analyticsTag)
        .replace(/{{profileId}}/g, escapeHtml(pageKey))
        .replace(/{{clickAnywhereAttr}}/g, clickAnywhereAttr)
        .replace(/{{profileImageSrc}}/g, escapeHtml(profileImageSrc))
        .replace(/{{name}}/g, name)
        .replace(/{{primaryLinkUrl}}/g, escapeHtml(primaryLinkUrl))
        .replace(/{{newsMediaName}}/g, newsMediaName)
        .replace(/{{newsSourceName}}/g, newsSourceName)
        .replace(/{{newsCategory}}/g, newsCategory)
        .replace(/{{newsPublishedAt}}/g, newsPublishedAt)
        .replace(/{{newsCommentCount}}/g, newsCommentCount)
        .replace(/{{newsHeroImageSrc}}/g, escapeHtml(newsHeroImageSrc))
        .replace(/{{newsHeroCaption}}/g, newsHeroCaption)
        .replace(/{{newsBodyHtml}}/g, newsBodyHtml)
        .replace(/{{newsCtaLabel}}/g, newsCtaLabel)
        .replace(/{{newsLinksSectionHtml}}/g, newsLinksSectionHtml)
        .replace(/{{newsTagsHtml}}/g, newsTagsHtml)
        .replace(/{{newsCommentsHtml}}/g, newsCommentsHtml)
        .replace(/{{newsRankingHtml}}/g, newsRankingHtml)
        .replace(/{{autoRedirectTag}}/g, '');
    } else {
      // ================================================================
      // 従来のカードデザイン (template.html)
      // ================================================================
      // 背景スタイルの生成
      let bodyStyleAttribute = '';
      if (page.background) {
        if (page.background.type === 'color' && page.background.value) {
          const val = escapeHtml(page.background.value);
          bodyStyleAttribute = `style="background-color: ${val}; --bg-page: ${val};"`;
        } else if (page.background.type === 'gradient' && page.background.value) {
          const val = escapeHtml(page.background.value);
          bodyStyleAttribute = `style="background: ${val}; --bg-page: ${val};"`;
        } else if (page.background.type === 'image' && page.background.value) {
          const bgImg = resolveAssetPath(page.background.value, relativeRoot);
          bodyStyleAttribute = `style="background-image: url('${escapeHtml(bgImg)}'); background-size: cover; background-position: center; background-attachment: fixed;"`;
        }
      }

      // リンクHTMLの生成
      let linksHtml = '';
      links.forEach((link, idx) => {
        const linkTitle = escapeHtml(link.title || `Link ${idx + 1}`);
        const rawUrl = link.url || '#';
        const safeUrl = sanitizeUrl(rawUrl);

        // リンクサムネイル画像（16:9比率）
        const linkImageSrc = resolveAssetPath(link.image || '', relativeRoot);

        const descHtml = link.description
          ? `<span class="link-button-desc">${escapeHtml(link.description)}</span>`
          : '';

        linksHtml += `
      <article class="link-card" data-link-title="${linkTitle}" data-link-url="${escapeHtml(safeUrl)}">
        <!-- 16:9 画像カード（クリックで移動） -->
        <a href="${escapeHtml(safeUrl)}" class="link-image-anchor" target="_blank" rel="noopener noreferrer" aria-label="${linkTitle}を開く">
          <div class="link-image-wrapper">
            <img src="${escapeHtml(linkImageSrc)}" alt="${linkTitle}" class="link-image" loading="lazy" width="1280" height="720">
            <div class="image-fallback-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <rect x="3" y="3" width="18" height="18" rx="2" stroke-width="2"/>
                <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/>
                <polyline points="21 15 16 10 5 21" stroke-width="2"/>
              </svg>
              <span>画像を表示できません</span>
            </div>
          </div>
        </a>

        <!-- リンクボタン（画像の下に配置） -->
        <a href="${escapeHtml(safeUrl)}" class="link-button" target="_blank" rel="noopener noreferrer">
          <div class="link-button-content">
            <span class="link-button-title">${linkTitle}</span>
            ${descHtml}
          </div>
          <svg class="link-button-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 19.5l15-15m0 0H8.25m11.25 0v11.25"/>
          </svg>
        </a>
      </article>
      `;
      });

      // テンプレート置換
      outputHtml = templateProfile
        .replace(/{{pageTitle}}/g, `${name} - ${siteTitle}`)
        .replace(/{{pageDescription}}/g, ogDescription)
        .replace(/{{canonicalUrl}}/g, escapeHtml(canonicalUrl))
        .replace(/{{siteTitle}}/g, siteTitle)
        .replace(/{{ogTitle}}/g, ogTitle)
        .replace(/{{ogDescription}}/g, ogDescription)
        .replace(/{{ogImage}}/g, escapeHtml(ogImageUrl))
        .replace(/{{relativeRoot}}/g, relativeRoot)
        .replace(/{{analyticsTag}}/g, analyticsTag)
        .replace(/{{profileId}}/g, escapeHtml(pageKey))
        .replace(/{{clickAnywhereAttr}}/g, clickAnywhereAttr)
        .replace(/{{bodyStyleAttribute}}/g, bodyStyleAttribute)
        .replace(/{{profileImageSrc}}/g, escapeHtml(profileImageSrc))
        .replace(/{{name}}/g, name)
        .replace(/{{bioHtml}}/g, bioHtml)
        .replace(/{{linksHtml}}/g, linksHtml)
        .replace(/{{autoRedirectTag}}/g, '');
    }

    fs.writeFileSync(path.join(pageDir, 'index.html'), outputHtml, 'utf-8');
    console.log(`  ✓ 生成完了: /${pageKey}/index.html [theme: ${pageTheme}] (リンク数: ${links.length})`);
  }

  // 7. トップページ (dist/index.html) の生成
  const rootMode = (config.site && config.site.rootMode) || 'portal';
  const defaultProfile = (config.site && config.site.defaultProfile) || profileKeys[0];

  let redirectMetaTag = '';
  let profilesListHtml = '';

  if (rootMode === 'redirect' && profileKeys.includes(defaultProfile)) {
    // リダイレクトモード
    redirectMetaTag = `<meta http-equiv="refresh" content="0; url=./${defaultProfile}/">`;
    profilesListHtml = `
      <div style="text-align: center; padding: 3rem 1rem;">
        <p style="margin-bottom: 1rem; color: var(--text-secondary);">プロフィールページへ移動中...</p>
        <a href="./${defaultProfile}/" class="error-button">${escapeHtml(config.pages[defaultProfile].name || defaultProfile)} へ移動</a>
      </div>
    `;
  } else {
    // ポータル一覧モード
    profileKeys.forEach((key) => {
      const p = config.pages[key];
      const pName = escapeHtml(p.name || key);
      const pBio = p.bio ? escapeHtml(p.bio.split('\n')[0]) : 'プロフィールリンク';
      const pImg = resolveAssetPath(p.profileImage || 'images/profile/default.png', './');
      const linksCount = Array.isArray(p.links) ? p.links.length : 0;

      profilesListHtml += `
      <a href="./${key}/" class="portal-item-link">
        <img src="${escapeHtml(pImg)}" alt="${pName}" class="portal-item-avatar">
        <div class="portal-item-info">
          <span class="portal-item-name">${pName}</span>
          <span class="portal-item-desc">${pBio}</span>
        </div>
        <span class="portal-item-badge">${linksCount} リンク</span>
      </a>
      `;
    });
  }

  const defaultOg = (config.site && config.site.defaultOgImage) || 'images/og/default.png';
  const defaultOgFull = defaultOg.startsWith('http') || !siteUrl ? defaultOg : `${siteUrl}/${defaultOg.replace(/^\/+/, '')}`;
  const portalClickAnywhereUrl = isGlobalClickAnywhereEnabled ? sanitizeUrl(defaultClickAnywhereUrl) : '';
  const portalClickAnywhereAttr = portalClickAnywhereUrl && portalClickAnywhereUrl !== '#'
    ? `data-click-anywhere-url="${escapeHtml(portalClickAnywhereUrl)}"`
    : '';

  let portalHtml = templateIndex
    .replace(/{{siteTitle}}/g, siteTitle)
    .replace(/{{siteDescription}}/g, siteDescription)
    .replace(/{{canonicalUrl}}/g, siteUrl ? `${siteUrl}/` : './')
    .replace(/{{ogImage}}/g, escapeHtml(defaultOgFull))
    .replace(/{{analyticsTag}}/g, analyticsTag)
    .replace(/{{redirectMetaTag}}/g, redirectMetaTag)
    .replace(/{{clickAnywhereAttr}}/g, portalClickAnywhereAttr)
    .replace(/{{profilesListHtml}}/g, profilesListHtml)
    .replace(/{{autoRedirectTag}}/g, '');

  fs.writeFileSync(path.join(DIST_DIR, 'index.html'), portalHtml, 'utf-8');
  console.log('  ✓ 生成完了: /index.html (ルートページ)');

  // 8. 404.html の配置
  if (template404) {
    fs.writeFileSync(path.join(DIST_DIR, '404.html'), template404, 'utf-8');
    console.log('  ✓ 生成完了: /404.html (Not Foundページ)');
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log('----------------------------------------------------');
  console.log(`✨ ビルド成功！ 全ての静的ファイルが dist/ に出力されました (${elapsed}s)`);
  console.log('----------------------------------------------------');
}

build();
