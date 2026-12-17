window.__ModuleLoader__.load({
  id: 'dsh-quay-bot',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const { useState, useMemo, useEffect, useRef, useCallback, useSyncExternalStore } = React

    const PANEL_ID = 'botmode'
    const HOME_FILES_PANEL_ID = 'botmode-home-files'
    /* A 方案：直连 botscreen 网关的 WS —— 画面下行与键鼠上行复用同一条连接。
       经 Cloudflare 隧道时只有 WS 是逐帧透传，二进制 HTTP 流会被中间层缓冲住。 */
    const gatewaySocket = { current: null, botId: '', frames: 0 }
    const NS = 'botmode'
    const ROSTER_KEY = 'dsh.botmode.roster.v1'
    /* Team roster written on the Host inside the team workspace, so a Bot can
       add teammates that every browser picks up on its next load. */
    const HOST_ROSTER_FILE = 'bot-team.json'

    const COLORS = ['#4d6bfe', '#2f9e6e', '#d97706', '#c2410c', '#7c3aed', '#0e7490', '#be185d', '#4b5563']

