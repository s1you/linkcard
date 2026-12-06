/**
 * Linkbio - Client-side Script
 * 
 * 主な機能:
 * 1. 全画面クリック遷移 (body[data-click-anywhere-url] が指定されている場合)
 * 2. リンククリックイベントの計測 (GoatCounter等と連携、表示中テーマも記録)
 * 3. 画像読み込みエラー時の自動フォールバック処理
 */

(function () {
  'use strict';

  function getActiveTheme() {
    return document.documentElement.getAttribute('data-active-theme') || 'card';
  }

  function init() {
    initClickAnywhere();
    initLinkTracking();
    initImageFallbacks();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /**
   * 画面のどこをクリックしても指定URLへ遷移させる処理
   * - 最前面のネイティブ <a> オーバーレイ (.click-anywhere-overlay) のクリック時は
   *   計測のみ送信してブラウザ標準の遷移（ユニバーサルリンク等含む）に任せる
   * - 万が一オーバーレイ以外が押された場合もフォールバックで確実に遷移
   */
  function initClickAnywhere() {
    if (!document.body) return;
    var targetUrl = document.body.getAttribute('data-click-anywhere-url');
    if (!targetUrl || targetUrl === '#') return;

    document.body.classList.add('is-click-anywhere');
    var profileId = document.body.getAttribute('data-profile-id') || 'unknown';
    var isNavigating = false;

    var overlay = document.querySelector('.click-anywhere-overlay');
    if (overlay) {
      overlay.addEventListener('click', function (e) {
        if (typeof e.button === 'number' && e.button !== 0) return;
        trackClickEvent(profileId, 'click-anywhere', targetUrl, 0);
      });
    }

    document.addEventListener(
      'click',
      function (e) {
        // オーバーレイのネイティブ <a> 遷移は邪魔せずブラウザに任せる
        if (e.target && e.target.closest && e.target.closest('.click-anywhere-overlay')) {
          return;
        }
        // 右クリック・中クリック等は除外
        if (typeof e.button === 'number' && e.button !== 0) return;
        if (isNavigating) {
          e.preventDefault();
          return;
        }

        e.preventDefault();
        e.stopPropagation();
        isNavigating = true;

        trackClickEvent(profileId, 'click-anywhere', targetUrl, 0);
        window.location.href = targetUrl;
      },
      true
    );
  }

  /**
   * リンククリック計測
   * 各リンク（16:9画像および下部のボタン）のクリックを検知してイベントを送信
   */
  function initLinkTracking() {
    var linkCards = document.querySelectorAll('.link-card');
    if (!linkCards.length) return;

    var profileId = document.body.getAttribute('data-profile-id') || 'unknown';

    linkCards.forEach(function (card, index) {
      var linkTitle = card.getAttribute('data-link-title') || ('Link ' + (index + 1));
      var linkUrl = card.getAttribute('data-link-url') || '';
      var anchors = card.querySelectorAll('a[href]');

      anchors.forEach(function (anchor) {
        anchor.addEventListener('click', function () {
          trackClickEvent(profileId, linkTitle, linkUrl, index + 1);
        });
      });
    });
  }

  /**
   * クリックイベントの送信処理（A/Bテスト用に表示中のテーマ名も含めて記録）
   */
  function trackClickEvent(profileId, linkTitle, linkUrl, linkOrder) {
    var activeTheme = getActiveTheme();

    // 1. GoatCounter 連携
    if (window.goatcounter && typeof window.goatcounter.count === 'function') {
      var eventPath = 'click/' + profileId + '/' + activeTheme + '/' + slugify(linkTitle);
      window.goatcounter.count({
        path: eventPath,
        title: 'Click [' + activeTheme + ']: ' + linkTitle + ' (' + profileId + ')',
        event: true
      });
    }

    // 2. Google Analytics (gtag) が導入されている場合の自動フォールバック
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'link_click', {
        event_category: 'Linkbio',
        event_label: linkTitle,
        profile_id: profileId,
        theme: activeTheme,
        destination_url: linkUrl,
        link_order: linkOrder
      });
    }

    // 3. 開発環境やコンソール確認用デバッグログ（ローカル時のみ）
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      console.log('[Linkbio Analytics] Click tracked:', {
        profileId: profileId,
        theme: activeTheme,
        title: linkTitle,
        url: linkUrl,
        order: linkOrder
      });
    }
  }

  /**
   * 画像読み込み失敗時のフォールバック処理
   */
  function initImageFallbacks() {
    var images = document.querySelectorAll('.link-image, .profile-avatar, .news-hero-image');
    images.forEach(function (img) {
      if (img.complete && img.naturalWidth === 0) {
        handleImageError(img);
      } else {
        img.addEventListener('error', function () {
          handleImageError(img);
        });
      }
    });
  }

  function handleImageError(img) {
    var wrapper = img.closest('.link-image-wrapper, .news-hero-image-wrap') || img.parentElement;
    if (wrapper) {
      wrapper.classList.add('is-fallback');
    }
  }

  /**
   * 文字列をイベントパス用の安全なスラッグに変換
   */
  function slugify(text) {
    if (!text) return 'link';
    return encodeURIComponent(
      text.trim().toLowerCase().replace(/[\s\t\n]+/g, '-').replace(/[^\w\-\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/g, '')
    ).substring(0, 40);
  }

})();
