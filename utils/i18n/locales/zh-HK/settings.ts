
export const settings = {
  settings: {
    title: "設定",
    nav: {
        general: "通用",
        appearance: "外觀設定",
        network: "網絡工具",
        display: "屏幕檢測",
        storage: "儲存管理",
        resources: "網路請求",
        developer: "開發者",
        modules: "模組管理",
        versions: "版本與更新"
    },
    general: {
        fontSettings: {
            title: "介面字體定制",
            desc: "為正文文本和彈窗標題定制個性化的介面排版字體。",
            bodyFont: "正文字體",
            bodyFontDesc: "改變所有數據、表格、說明文本與診斷報告的正文字體。",
            modalTitleFont: "彈窗標題字體",
            modalTitleFontDesc: "改變所有彈出窗口、對話框和設定標題的字體樣式。",
            codeFont: "程式碼/等宽字體",
            codeFontDesc: "改變所有程式碼塊、終端機、路徑與變數的等寬字體樣式。",
            defaultFont: "系統預設 (MiSans)",
            defaultCodeFont: "系統預設等寬字體",
            mismatchError: "所選字體不支援目前介面語言（{lang}），已自動為您攔截。請先在「儲存管理」中下載該字體或切換介面語言！",
            mismatchTitle: "字體語言不兼容",
            fontNames: {
                googlesansflex: "Google Sans Flex",
                notosans: "Noto Sans",
                roboto: "Roboto Regular",
                harmonyossanssc: "華為鴻蒙體 (HarmonyOS Sans SC)",
                misans: "小米蘭亭體 (MiSans)",
                smileysans: "得意黑 (Smiley Sans Oblique)",
                zcoolxiaowei: "站酷小薇體",
                sawarabigothic: "Sawarabi Gothic",
                notosanssc: "思源黑體 (Noto Sans SC)",
                notosanstc: "思源繁體 (Noto Sans TC)",
                notosansjp: "思源日文 (Noto Sans JP)",
                jetbrainsmono: "JetBrains Mono",
                firacode: "Fira Code",
                robotomono: "Roboto Mono",
                sourcecodepro: "Source Code Pro",
                geist: "Geist"
            }
        },
        fontFix: {
            title: "字體渲染修復",
            desc: "透過強制 GPU 硬體加速抗鋸齒與首屏靜默微調重繪，修復部分瀏覽器中出現的字體模糊問題。"
        },
        showTabs: {
            title: "顯示導航列",
            desc: "在內容上方顯示用於篩選分類的選項卡，若所有選項卡都為空將自動隱藏。"
        },
        showSearch: {
            title: "啟用搜尋欄",
            desc: "在標籤欄上方顯示搜尋欄，以便快速篩選主面板的類目與卡片內容。"
        },
        searchScope: {
            title: "搜尋範圍",
            desc: "選擇搜尋關鍵字的匹配範圍。",
            options: {
                all: "全部文字",
                category: "卡片欄目",
                title: "卡片標題",
                value: "檢測數值"
            }
        },
        searchMode: {
            title: "搜尋模式",
            desc: "選擇模糊匹配或精確匹配。",
            options: {
                fuzzy: "模糊匹配",
                exact: "精確匹配"
            }
        },
        simpleMode: {
            title: "極簡模式",
            desc: "隱藏部分複雜的技術細節，僅顯示核心資訊。"
        },
        scrollbar: {
            title: "隱藏主頁捲動條",
            desc: "僅隱藏主頁面上的預設捲動條樣式。"
        },
        globalScrollbar: {
            title: "全局隱藏捲動條",
            desc: "禁止並隱藏頁面中所有元素的捲動條（包括對話方塊內）。"
        },
        themeColor: {
            title: "主題色彩",
            desc: "選擇應用的主要交互色彩配搭。"
        },
        animationStyle: {
            title: "動畫風格",
            desc: "設定頁面元素載入時的動畫方式。",
            options: {
                slideUp: "向上滑入",
                fade: "淡入",
                flyIn: "向左飛入",
                zoom: "縮放彈出"
            }
        },
        timeFormat: {
            title: "時間格式",
            desc: "在 12 小時制和 24 小時制之間切換。"
        },
        performance: {
            title: "停用模糊",
            desc: "停用模糊特效與透明度以提升介面流暢度（減少 GPU 消耗）。"
        },
        interfaceMaterial: {
            title: "介面材質",
            desc: "切換首頁搜尋列、導覽列及彈窗懸浮背板的介面材質效果。",
            options: {
                opaque: "不透明",
                backdrop: "背板模糊",
                progressive: "漸進模糊"
            },
            unsupportedBackdropHint: "當前瀏覽器不支援 backdrop-filter 背景模糊合成，已鎖定為不透明實體背板。",
            unsupportedProgressiveHint: "當前瀏覽器不支援 mask-image 漸進模糊合成，僅可使用不透明或背板模糊材質。",
            disabledByBlurHint: "已隨全域「停用模糊」同步關閉，當前退回為不透明實體背板。"
        },
        animations: {
            title: "停用動畫",
            desc: "關閉頁面切換與卡片載入等所有動畫效果。"
        },
        disableTabAnimations: {
            title: "停用首頁 Tab 切換過渡動畫",
            desc: "關閉首頁分類標籤切換時的過渡動畫，直接瞬間切換。"
        },
        fastAnimations: {
            title: "加快過渡動畫",
            desc: "加快頁面元素的懸停、展開等互動過渡動畫的速度。"
        },
        collapseHeader: {
            title: "收納欄目",
            desc: "在電腦端隱藏頂部導航條上比較生僻的各類功能按鍵。"
        },
        cardVisibility: {
            title: "自訂顯示項",
            desc: "如果您不希望在主介面看到某些卡片或分組，可以在這裡按需隱藏。"
        },
        restoreNotifications: {
            title: "恢復通知卡片",
            desc: "重新顯示在儀表板頂部被您手動關閉的所有通知卡片。",
            button: "恢復所有通知",
            empty: "暫無被關閉的通知"
        },
        quickSummaryVisibility: {
            title: "快速概要",
            desc: "重新顯示主介面頂部的快速概要卡片（包含網路狀態、安全指標等）。",
            restoreBtn: "恢復顯示",
            activeState: "已恢復顯示"
        },
        udpBypass: {
            title: "啟用 UDP 網絡代理 (完全繞過跨域)",
            desc: "使用UDP映射API提取網絡工具端點，徹底解決由於CORS產生的任何網絡请求攔截。",
            unsupportedEnv: "當前運行環境不支援開啟UDP",
            checkingUdp: "正在檢查 UDP 支援...",
            recheckUdp: "重新檢查",
            limitationsTitle: "局限性與限制",
            limitationsList: [
                "代理中轉延遲：所有請求均需要經過部署的雲端代理伺服器進行中轉，會增加網絡傳輸延遲。",
                "隱藏真實 IP：目標節點只能獲取到雲端代理伺服器的 IP 地址，無法檢測您實際電腦的本地出口 IP。",
                "區域定位偏差：受限於代理伺服器所在的物理位置，診斷結果可能會出現區域定位偏差。",
                "併發頻率限制：高頻併發進行網絡診斷可能觸發中轉節點的防刷和流量頻率限制。"
            ],
            pros: "無需任何配置，支援的環境下開箱即用，體驗簡單快捷。",
            cons: "較高的延遲，無法暴露真實客戶端 IP，極度依賴中轉伺服器且有潛在頻控。",
            prosLabel: "優勢",
            consLabel: "劣勢"
        },
        userscriptBypass: {
            title: "篡改猴(Tampermonkey)跨域腳本輔助 (直連繞過)",
            desc: "透過安裝在瀏覽器中的 Tampermonkey 腳本，直接從您的實際電腦發起網絡診斷與 TLS 指紋請求，不經過任何伺服器代理，完全繞過 CORS 攔截。安全、高速、直連。",
            recommended: "推薦方案",
            statusActive: "腳本已激活並成功連接",
            statusInactive: "未檢測到腳本執行或尚未安裝",
            installGuide: "腳本安裝指南",
            copyScript: "複製腳本代碼",
            quickInstall: "一鍵快速安裝 (推薦)",
            manualInstallBackup: "手動複製貼上 (備用)",
            copied: "已複製到剪貼簿!",
            enableBtn: "優先啟用篡改猴腳本跨域直連",
            disableBtn: "不啟用 (Fallback)",
            recheck: "重新檢測狀態",
            checking: "正在檢查腳本狀態...",
            pros: "網路直連、超低延遲、準確捕獲客戶端真實出口 IP、完全隱私安全、無任何頻控限制。",
            cons: "需要首次手動安裝瀏覽器擴充功能並配置一次腳本代碼。",
            comparisonTitle: "跨域繞過方式對比",
            methodHeader: "特性對比",
            udpBypassHeader: "UDP 雲端代理 (伺服器)",
            userscriptBypassHeader: "篡改猴腳本 (本地直連)",
            steps: {
                step1: "在瀏覽器中安裝 **Tampermonkey (篡改猴)** 或類似的用戶腳本管理擴充功能。",
                step2: "點擊該擴充功能的圖示，選擇 **「新增腳本」 (Create a new script)**。",
                step3: "複製下方完整的腳本代碼，在編輯器中全部貼上覆蓋並儲存 (Ctrl+S)。",
                step4: "儲存成功後，重新整理本頁面。系統將會自動與腳本握手連接！"
            }
        },
        exportSettings: {
            title: "匯出與匯入設定",
            desc: "匯出您目前的各項設定與偏好，或匯入設定以在遷移平台後快速配置。",
            exportBtn: "匯出",
            importBtn: "匯入",
            importSuccess: "設定匯入成功！頁面即將重新載入。",
            importError: "無效的設定檔案。"
        },
        appExportSettings: {
            title: "「匯出」功能設定",
            desc: "控制儀表板「匯出」功能的格式與清晰度。",
            imageScale: "圖片上採樣率",
            pdfFormat: "PDF 頁面格式",
            pdfFont: "PDF 匯出字型",
            scales: {
                scale1: "1x - 原始解析度",
                scale2: "2x - 視網膜高清",
                scale3: "3x - 超清",
                scale4: "4x - 極清"
            },
            formats: {
                a4: "A4 (210 × 297 毫米)",
                letter: "Letter (8.5 × 11 英吋)",
                legal: "Legal (8.5 × 14 英吋)"
            },
            fonts: {
                auto: "自動 / 語言預設字型",
                helvetica: "Helvetica (無襯線體)",
                times: "Times New Roman (襯線體)",
                courier: "Courier (等寬字型)"
            }
        }
    },
    network: {
        toolbar: {
            runAll: "一鍵全面診斷",
            runningAll: "正在診斷...",
            exportJson: "匯出 JSON",
            exportText: "複製文字報告",
            copiedReport: "已複製報告",
            clientDirectNote: "DNS 與 IPv6 始終只從瀏覽器直連探測",
            proxyFallbackActive: "已為 IPv4 與連通性啟用伺服器代理備援"
        },
        origin: {
            direct: "瀏覽器直連",
            userscript: "油猴腳本繞過",
            proxy: "伺服器代理",
            blocked: "安全策略攔截",
            clientOnly: "只限用戶端直連"
        },
        privacySummary: {
            title: "私隱一致性交叉比對",
            idle: "執行診斷以自動交叉比對出口 IP、WebRTC 與 DNS 歸屬是否一致。",
            aligned: "一致性良好 · 未發現 WebRTC 或 DNS 洩漏",
            leak_warning: "偵測到潛在洩漏或區域不一致",
            partial: "部分完成 · 補全其餘檢測項後可生成完整比對結論",
            findings: {
                webrtc_ip_mismatch: "WebRTC 暴露了與目前出口 IP 不同的公網 IP",
                webrtc_vs_proxy_exit: "IPv4 經由伺服器代理取得，而 WebRTC 暴露了瀏覽器真實公網 IP",
                webrtc_ip_aligned: "WebRTC 公網候選 IP 與出口 IP 一致",
                webrtc_mdns_protected: "WebRTC 本機位址已透過 mDNS (.local) 混淆保護",
                webrtc_lan_exposed: "WebRTC 暴露了區域網絡私有 IP（未發現公網 IP 洩漏）",
                webrtc_blocked_or_empty: "未偵測到任何 WebRTC ICE 候選位址洩漏",
                dns_proxied_unreliable: "DNS 探測經由伺服器代理，結果可能反映伺服器解析器",
                dns_geo_mismatch: "DNS 解析器所屬國家/地區與出口 IP 不一致",
                dns_geo_aligned: "DNS 解析器所屬區域與出口 IP 一致",
                dns_blocked_or_failed: "DNS 解析器無法連線或遭瀏覽器私隱規則阻擋"
            }
        },
        ip: {
            title: "IP 配置資訊",
            ipv4: "IPv4",
            ipv4_desc: "標準互聯網協議",
            ipv6: "IPv6",
            ipv6_desc: "下一代互聯網協議",
            fetch: "查詢 IP",
            check_v6: "檢測 IPv6",
            success_v6: "支援 IPv6",
            fail_v6: "不支援 IPv6",
            pending_v4: "點擊「查詢 IP」或「一鍵全面診斷」以檢測出口 IPv4 詳情...",
            pending_v6: "等待檢測本機 IPv6 狀態...",
            copy_ipv4_aria: "複製 IPv4 位址",
            copy_ipv6_aria: "複製 IPv6 位址",
            detail_location: "地理位置",
            detail_isp: "網絡商",
            detail_asn: "自治系統",
            detail_timezone: "時區",
            detail_zip: "郵遞區號",
            detail_fraud: "欺詐分數",
            detail_residential: "家居寬頻",
            detail_broadcast: "廣播 IP",
            detail_ua: "用戶代理",
            yes: "是",
            no: "否"
        },
        diagnostics: {
            title: "進階網絡診斷",
            webrtc: {
                title: "WebRTC 洩漏檢測",
                desc: "透過多組冗餘 STUN 伺服器探測真實的區域網絡或公網 ICE 候選位址。",
                btn: "開始檢測",
                emptyScanned: "未暴露任何 ICE 候選位址（WebRTC 已被停用或封鎖）。",
                stunMeta: "Cloudflare & Google STUN · 收集完成自動收斂",
                columns: { type: "類型", ip: "IP 位址", proto: "協定", port: "連接埠", category: "範圍" },
                categories: {
                    mdns: "mDNS 混淆",
                    private_lan: "私有內網",
                    public_v4: "公網 IPv4",
                    public_v6: "公網 IPv6",
                    relay: "中繼",
                    unknown: "未知"
                }
            },
            dns: {
                title: "DNS 洩漏檢測",
                desc: "強制於瀏覽器本機直連識別 DNS 解析器，絕不經過伺服器代理。",
                btn: "檢測 DNS",
                label_ip: "DNS 伺服器 IP",
                label_geo: "DNS 地理位置",
                error: "無法檢測用戶端 DNS 解析器（可能遭廣告攔截器、CORS 或網絡策略阻擋）。"
            },
            proto: {
                title: "協定支援",
                desc: "檢測瀏覽器對 HTTP/2 和 HTTP/3 (QUIC) 的支援情況。",
                btn: "檢查協定",
                h2: "HTTP/2",
                h3: "HTTP/3",
                status: {
                    supported: "已支援",
                    unverified_timing: "無法核驗（Timing-Allow-Origin 受限）",
                    unsupported: "不支援",
                    error: "探測失敗"
                }
            }
        },
        connectivity: {
            title: "連通性測試",
            placeholder: "輸入網址 (例如 example.com)",
            btn: "測試",
            label_status: "狀態",
            label_code: "HTTP 狀態碼",
            label_latency: "延遲",
            label_origin: "探測鏈路",
            statuses: {
                success: "連線正常",
                opaque: "可連線（No-CORS 不透明回應）",
                error: "連線失敗",
                blocked: "已被安全策略攔截"
            }
        },
        cdn: {
            title: "CDN 狀態",
            check_all: "檢查全部",
            idle: "待檢測",
            error: "失敗"
        }
    },
    display: {
        deadPixel: {
            title: "壞點檢測",
            desc: "全屏幕顯示純色背景，幫助您尋找屏幕上的壞點或亮點。點擊任意處退出。",
            click_to_exit: "點擊任意處退出",
            colors: { red: "紅", green: "綠", blue: "藍", white: "白", black: "黑" }
        },
        hdr: {
            title: "HDR 狀態",
            desc: "檢測目前顯示器和瀏覽器對高動態範圍內容的支援。",
            rangeScreen: "屏幕動態範圍",
            rangeVideo: "視訊動態範圍",
            brightnessTest: "EDR 亮度測試",
            brightnessDesc: "如果支援 HDR/EDR，中間的方塊應比白色背景更亮。",
            labelSdr: "SDR 白色",
            labelEdr: "EDR 高亮白"
        },
        gamut: {
            title: "廣色域測試 (P3)",
            desc: "如果在紅色方塊中能看到 Logo，說明您的裝置支援 P3 廣色域。",
            unsupported: "您的瀏覽器不支援 Display-P3 色域檢測。"
        },
        gradient: {
            title: "色深與灰階",
            desc: "檢查色彩過渡是否平滑（無斷層）以及暗部細節。"
        },
        motion: {
            title: "動態模糊與幀率檢測",
            desc: "請雙眼注視移動的滑塊。如果滑動不平滑或者邊緣有嚴重拖影，可能說明系統正在掉幀或刷新率偏低。"
        }
    },
    storage: {
        local: {
            title: "本地資料",
            clearDesc: "清除所有網站資料",
            clearBtn: "清除"
        },
        sw: {
            title: "Service Workers",
            desc: "管理後台運行的 Service Worker 腳本。",
            unregisterBtn: "登出所有"
        },
        usageLabel: "儲存空間使用率",
        fonts: {
            title: "字型快取管理",
            desc: "為顯著減小應用程式體積，診斷報告匯出的各種非英文字型已改為從全球 CDN 按需拉取。在此您可以預先下載字型以便離線產生 PDF，或將其刪除以釋放瀏覽器快取空間。",
            name: "字型名稱",
            languages: "適用語言",
            status: "狀態",
            cached: "已快取 ({size})",
            notCached: "未快取 (CDN 載入)",
            downloading: "正在下載...",
            downloadBtn: "下載",
            deleteBtn: "刪除",
            sizeUnknown: "未知大小",
            downloadSuccess: "字型下載成功！",
            deleteSuccess: "字型已成功清除！",
            downloadFailed: "下載字型失敗，請檢查網路。",
            deleteFailed: "刪除字型失敗。",
            labels: {
                googlesansflex: "英語 / 拉丁文",
                notosans: "多語言 / 西里爾文",
                roboto: "俄語 / 西里爾文",
                harmonyossanssc: "簡體中文 / 英文",
                misans: "簡體中文 / 英文",
                zcoolxiaowei: "中文 (簡體與繁體)",
                sawarabigothic: "日語",
                notosanssc: "簡體中文",
                notosanstc: "繁體中文",
                notosansjp: "日文"
            }
        },
        locales: {
            title: "語言包快取管理",
            desc: "為減少初始載入時間，除核心英文語言包外，其他語言包均可按需動態載入。在此您可以預先下載語言包以便離線使用，或將其清除以釋放空間。",
            name: "語言包",
            code: "語言代碼",
            status: "狀態",
            cached: "已快取 ({size})",
            notCached: "未快取 (點擊下載)",
            downloading: "正在下載...",
            downloadBtn: "下載",
            deleteBtn: "刪除",
            sizeUnknown: "未知大小",
            downloadSuccess: "語言包下載成功！",
            deleteSuccess: "語言包已成功清除！",
            downloadFailed: "下載語言包失敗，請檢查網路。",
            deleteFailed: "刪除語言包失敗。",
            coreLanguage: "核心語言 (內置)",
            notDownloadedTooltip: "該語言包尚未下載。點擊將自動下載並完成切換。",
            cannotDeleteActive: "無法刪除目前正在使用的語言包，以避免出現渲染問題。"
        }
    },
    resources: {
        title: "網路請求監控",
        subtitle: "監控和分析應用產生的網路請求（區分原生 Fetch、UDP 轉發與用戶腳本）",
        clear: "清空記錄",
        empty: "暫無網路請求記錄",
        searchPlaceholder: "搜尋請求地址...",
        all: "全部",
        columns: {
            url: "請求地址",
            method: "請求方法",
            type: "發起類型",
            status: "狀態",
            duration: "耗時",
            time: "時間戳"
        },
        types: {
            udp: "UDP 轉發",
            native: "原生請求",
            script: "用戶腳本",
            unknown: "其他"
        },
        details: {
            title: "請求詳情",
            id: "請求 ID",
            url: "請求地址",
            method: "請求方法",
            type: "請求類型",
            status: "響應狀態",
            duration: "耗時",
            initiator: "發起者",
            timestamp: "時間戳",
            pending: "載入中...",
            openUrl: "打開目標地址"
        }
    },
    developer: {
        config: {
            simulateCrash: "模擬應用崩潰",
            clearConsoleCache: "清除控制台與 PWA 快取",
            clearConsoleCacheDesc: "強制註銷 Service Worker 並清除 Cache Storage 快取",
            defaultConsoleTitle: "預設控制台",
            consoleNone: "無（系統預設）",
            consoleVConsole: "vConsole",
            consoleEruda: "Eruda",
            recordEvents: "記錄事件",
            recordEventsDesc: "自動記錄視窗與網絡事件",
            vconsole: "vConsole 整合",
            vconsoleDesc: "啓用騰訊 vConsole 面板",
            eruda: "Eruda 整合",
            erudaDesc: "啓用 Eruda 面板",
            erudaDefaultTab: "預設啓用標籤頁",
            erudaDefaultTabDesc: "選擇打開 Eruda 控制台時預設聚焦的標籤頁",
            vconsoleDefaultTab: "預設 vConsole 標籤頁",
            vconsoleDefaultTabDesc: "選擇打開 vConsole 時預設聚焦的標籤頁",
            vconsoleTabs: {
                default: "預設 (Default)",
                system: "系統 (System)",
                network: "網絡 (Network)",
                element: "元素 (Element)",
                storage: "儲存 (Storage)"
            },
            erudaTabs: {
                console: "控制台 (Console)",
                elements: "元素 (Elements)",
                network: "網絡 (Network)",
                resources: "資源 (Resources)",
                sources: "源碼 (Sources)",
                info: "資訊 (Info)",
                snippets: "片段 (Snippets)",
                timing: "載入時間 (Timing)",
                features: "特性 (Features)",
                monitor: "監控 (Monitor)",
                fps: "幀率 (FPS)"
            },
            loadSnippets: "預先注入代碼片段",
            loadSnippetsDesc: "選擇將哪些常用的快捷代碼片段注入到 Eruda 控制台中",
            snippetClearLocal: "清理本地存儲 (LocalStorage)",
            snippetClearSession: "清理會話存儲 (SessionStorage)",
            snippetShowCookies: "顯示所有 Cookie",
            snippetToggleBlur: "切換背景模糊 (修復白屏遮擋)",
            snippetToggleEditable: "切換頁面文字可編輯狀態",
        },
        warning: {
            title: "操作極度危險！",
            desc: "這裡是為開發者準備的偵錯區域。如果不清楚自己在做什麼，請立即關閉視窗！\n\n任何誘導你在此處貼上代碼的人都是詐騙。執行未知代碼可能導致你的私隱洩露、帳號被盜或裝置被惡意控制。",
            agree: "我已知曉風險，繼續",
            cancel: "算了，不用這功能了",
            disabled_title: "開發者模式已停用",
            disabled_desc: "你剛才選擇了取消。如果遇到問題想排障，隨時都能把它重新打開。",
            reenable: "重新打開並接受風險"
        },
        nav: {
            events: "事件流",
            inspector: "物件檢查",
            console: "控制台"
        },
        actions: {
            float: "浮動視窗",
            loadVConsole: "載入 vConsole",
            dock: "恢復到底部"
        },
        events: {
            placeholder: "等待系統事件...",
            copy: "複製日誌",
            clear: "清空"
        },
        console: {
            placeholder: "輸入 JS 代碼 (輸入 '\\' 查看預設)...",
            clearInput: "清除輸入",
            resultPlaceholder: "運行結果將顯示在這裡...",
            copy: "複製結果",
            download: "下載結果",
            clear: "清空結果",
            quickCommands: "快捷指令",
            run: "立即運行",
            presets: {
                userAgent: { label: "User Agent", desc: "查看瀏覽器 UA 字串" },
                screenInfo: { label: "螢幕資訊", desc: "解像度與像素比例" },
                cookies: { label: "Cookies", desc: "顯示所有 Cookie" },
                clearStorage: { label: "清空本地儲存", desc: "擦除 LocalStorage 資料" },
                editPage: { label: "編輯頁面", desc: "切換頁面內容是否可編輯" },
                disableBlur: { label: "停用模糊", desc: "切換全域模糊效果" },
                blockClicks: { label: "阻斷點擊", desc: "切換全域事件攔截" },
                getKeys: { label: "取得所有鍵", desc: "列出 LocalStorage 中的鍵名" },
                reload: { label: "重新載入", desc: "強制重新整理當前頁面" },
                performance: { label: "效能計時", desc: "當前時間戳（毫秒）" },
                network: { label: "網絡資訊", desc: "連線與頻寬情況" },
                memory: { label: "記憶體狀況", desc: "堆疊記憶體大小 (僅 Chrome)" }
            }
        },
        floating_state: {
            title: "開發者工具處於懸浮窗模式",
            desc: "開發者工具視窗已從當前模態框分離，以提供更好的體驗。",
            return: "返回模態框"
        }
    },
    modules: {
        title: "模組管理",
        desc: "監控和管理已載入的模態框組件。卸載未使用的模組可以釋放記憶體和 GPU 資源。",
        headers: {
            name: "模組名稱",
            status: "狀態",
            impact: "資源佔用",
            action: "操作"
        },
        status: {
            active: "運行中",
            inactive: "閒置",
            cached: "已緩存",
            system: "系統核心",
            locked: "已鎖定"
        },
        impact: {
            low: "低",
            med: "中",
            high: "高"
        },
        actions: {
            unload: "卸載",
            unloadAll: "卸載所有活動模組"
        },
        settingsTitle: "模組設定",
        disableCache: "禁用緩存",
        disableCacheDesc: "用完即銷毀，每次打開都走一遍載入流程，絕不緩存到本地，適合資源緊張的情況。",
        disableLazyLoading: "禁用延遲載入",
        disableLazyLoadingDesc: "預設緩存全部模組到本地，並在啟動時提前載入所有資源。",
        alwaysShowLoading: "始終顯示載入提示",
        alwaysShowLoadingDesc: "不論模組是否緩存，打開時始終顯示載入指示器，以提升視覺一致性。",
        lazyTabChange: "標籤頁延遲載入",
        lazyTabChangeDesc: "切換設定標籤頁時，顯示一個模糊遮罩和載入圓環，攔截點擊事件，以模擬過渡載入並防止誤觸。",
        mutualCacheTag: "與禁用懶加載互斥",
        mutualLazyTag: "與禁用緩存互斥",
        mutualCacheWarning: "💡 已啟用 '禁用懶加載'，本項已被自動關閉",
        mutualLazyWarning: "💡 已啟用 '禁用緩存'，本項已被自動關閉",
        forceLoadingTag: "隨禁用緩存聯動",
        forceLoadingWarning: "💡 已啟用 '禁用緩存'，本項已被強制開啟",
        overlay: {
            cacheDisabled: "禁用緩存已開啟",
            lazyLoadingDisabled: "禁用懶加載已開啟",
            managementUnavailable: "管理功能不可用，請在設置中關閉該選項後重試。",
            openSettings: "展開設置"
        }
    },
    versions: {
        title: "軟件版本",
        desc: "檢視當前核心軟件版本和已載入模組。如有需要可強制拉取更新代碼。",
        forcePull: "檢查更新",
        applyUpdate: "套用更新並重啟",
        upToDate: "目前的應用程式是最新的。",
        lastChecked: "上次檢查時間: ",
        coreApp: "核心應用程式",
        installedModules: "已安裝模組",
        libraries: "核心依賴庫"
    }
  }
,
  "modules": {
    "impact": {
      "high": "高",
      "med": "中",
      "low": "低"
    },
    "title": "模組",
    "desc": "管理動態載入的工具。",
    "status": {
      "active": "活躍",
      "cached": "已快取",
      "inactive": "未啟動",
      "system": "系統",
      "locked": "已鎖定"
    },
    "actions": {
      "unloadAll": "全部卸載",
      "unload": "卸載"
    },
    "headers": {
      "name": "名稱",
      "status": "狀態",
      "impact": "影響",
      "action": "操作"
    }
  },
  "versions": {
    "upToDate": "應用程式已是最新版本。",
    "title": "軟件版本",
    "desc": "檢視當前核心軟件版本和已載入的模組。如有需要可擷取更新。",
    "applyUpdate": "套用更新",
    "forcePull": "檢查更新",
    "lastChecked": "最後檢查:",
    "coreApp": "核心應用程式",
    "libraries": "核心函式庫",
    "installedModules": "已安裝模組"
  },
  "developer": {
    "config": {
      "recordEvents": "記錄事件",
      "recordEventsDesc": "自動記錄視窗與網絡事件",
      "defaultConsoleTitle": "預設控制台",
      "consoleVConsole": "vConsole",
      "consoleEruda": "Eruda",
      "vconsoleDefaultTab": "預設 vConsole 標籤頁",
      "vconsoleDefaultTabDesc": "選擇開啟 vConsole 時聚焦的標籤頁。",
      "vconsoleTabs": {
        "default": "預設",
        "system": "系統",
        "network": "網絡",
        "element": "元素",
        "storage": "儲存"
      },
      "erudaDefaultTab": "預設 Eruda 標籤頁",
      "erudaDefaultTabDesc": "選擇開啟 Eruda 時聚焦的標籤頁。",
      "erudaTabs": {
        "console": "控制台",
        "elements": "元素 (DOM)",
        "network": "網絡",
        "resources": "資源",
        "sources": "源碼",
        "info": "資訊",
        "snippets": "程式碼片段",
        "timing": "時間",
        "features": "功能",
        "monitor": "監控",
        "fps": "FPS"
      },
      "loadSnippets": "程式碼片段",
      "snippetClearLocal": "清除 LocalStorage",
      "snippetClearSession": "清除 SessionStorage",
      "snippetShowCookies": "顯示 Cookies",
      "snippetToggleBlur": "切換頁面模糊",
      "snippetToggleEditable": "切換頁面可編輯",
       "simulateCrash": "模擬開發崩潰",
       "clearConsoleCache": "清除控制台與 PWA 快取",
       "clearConsoleCacheDesc": "強制註銷 Service Worker 並清除 Cache Storage 快取"
    }
  }

};
