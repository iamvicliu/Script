// ==UserScript==
// @name         Pico论坛替换title
// @namespace    Pico_title_replace
// @version      0.2.1
// @description  Pico论坛自动替换title，包含帖子详情、版块详情、个人主页（历史归档脚本）
// @author       维克牛
// @match        https://bbs.picovr.com/*
// @icon         https://zstatic.picovr.com/pico/global/imgs/header/favicon.ico
// @grant        none
// ==/UserScript==

// 历史归档脚本：编写于 2022-03-19，更新于 2022-09-27（若官网前端类名变动需同步调整）

(function() {
    'use strict';
    function updateTitle() {
        var nextTitle = '';
        if (document.URL.includes('post/')) {
            var postEl = document.getElementsByClassName('index__titleText__c0Gll community-post-title-text')[0];
            if (postEl && postEl.textContent) nextTitle = '帖子-' + postEl.textContent.trim();
        } else if (document.URL.includes('category/')) {
            var catEl = document.getElementsByClassName('pico-typography index__title___71vLP')[0];
            if (catEl && catEl.textContent) nextTitle = '版块-' + catEl.textContent.trim();
        } else if (document.URL.includes('user/')) {
            var userEl = document.getElementsByClassName('index__userName___R7Kz0')[0];
            if (userEl && userEl.textContent) nextTitle = '个人-' + userEl.textContent.trim();
        }
        if (nextTitle && document.title !== nextTitle) {
            document.title = nextTitle;
        }
    }
    setInterval(updateTitle, 1000);
})();
