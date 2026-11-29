// ==UserScript==
// @name         Offcloud-Remote-Switch
// @namespace    http://tampermonkey.net/
// @version      0.1
// @description  自动修改Offcloud网站里Remote功能的发送对象
// @author       维克牛
// @match        https://*.offcloud.com/*
// @grant        none
// ==/UserScript==

// 历史归档脚本（编写于 2019-12-24，页面若改版可能已失效）

(function() {
    'use strict';

    setTimeout(function() {
        var options = document.getElementsByTagName('option');
        if (options && options.length > 3) {
            options[3].selected = true;
        }
    }, 3000);
})();
