# 新版後台說明與功能對照

- 新版後台：`/admin/studio/`　舊版後台：`/admin/`（完整保留，兩邊讀寫同一份資料、共用同一個 GitHub 登入）
- 按「發布」＝直接更新正式網站（與舊版的「發布」相同，沒有另外的草稿審核）
- 尚未發布的修改會暫存在使用者自己的瀏覽器，只用來救回內容；正式資料仍以 GitHub 為準

## 架構

| 位置 | 用途 |
|---|---|
| `public/admin/config.yml` | 欄位定義，新舊後台共用。新增欄位時只改這裡，沒指定分區的欄位會自動出現在新後台的「其他欄位」 |
| `src/admin/studio/` | 新後台介面（`schema.js` 分區、`doc.js` 只改動到的 YAML/JSON、`gh.js` GitHub 讀寫、`entry.js` 編輯狀態） |
| `src/admin/preview/` | 用正式前台頁面元件渲染未發布內容的預覽引擎 |
| `integrations/admin-studio.mjs` | 建置到 `dist/admin/studio/`。失敗時只記錄錯誤，不會擋住公開網站更新 |
| `tests/admin/` | 測試。模擬 GitHub 使用複製出來的儲存庫，不連正式站 |

## 左側選單

與前台導覽列（`src/components/Navbar.astro`）同名、同順序，定義在 `src/admin/studio/schema.js` 的 `SITE`。
前台導覽列改名或調整順序時，兩邊要一起改；`node tests/admin/mapping.mjs` 會檢查是否一致，以及有沒有內容還沒歸到任何頁面。

## 測試方法

1. `npm run build`
2. `node tests/admin/doc.test.mjs`（資料往返）、`node tests/admin/mapping.mjs`（欄位對照）
3. `node tests/admin/mock-github.mjs <暫存資料夾>`，開 `http://localhost:4401/admin/studio/`，在主控台設定
   `localStorage['studio-test-api']=location.origin+'/gh'` 與 `localStorage['decap-cms-user']='{"token":"mock"}'` 後重新整理
4. 主控台執行 `await (await import('/__test.js')).run()`；版面檢查用 `/__layout.js`，新舊效能比較用 `/__perf.js`

## 回到舊版

- 使用者：直接開 `/admin/` 即可，最新內容都在，不需要還原資料。新後台每個畫面的「更多操作」也有「在舊版後台開啟」
- 要完全移除新版：從 `astro.config.mjs` 拿掉 `adminStudio()` 那一行再發布。基準版標籤為 `admin-baseline`

## 操作對照

| 功能 | 舊入口 | 新入口 | 驗證案例（`tests/admin/ui.test.js`） |
|---|---|---|---|
| 登入／登出 | GitHub 登入 | 相同的登入服務 | 登入過期保留內容（實際 GitHub 登入未在本機驗證） |
| 列表搜尋、排序 | 集合列表 | 集合列表，另有狀態篩選，返回時保留 | 返回列表保留搜尋 |
| 新增／發布 | 新增、發布 | 新增、發布（發布前列出變更摘要） | 新增消息並預覽發布刪除 |
| 複製一筆 | 發布選單 › 複製 | 更多操作 › 複製成新的一筆 | 複製課程屆別與重複擋下 |
| 刪除整筆 | 頂列「刪除內容」 | 更多操作 › 刪除整筆資料（需輸入名稱） | 新增消息並預覽發布刪除 |
| 清單新增、排序、刪除 | 逐筆展開 | 清單＋右側編輯面板；另有批次改分類、顯示／隱藏、移動、刪除 | 批次改分類隱藏移動刪除可復原 |
| 分類管理 | 各欄目的分類欄位 | 各欄目 › 分類管理（新增合併、分類筆數） | 分類新增改名排序停用合併刪除 |
| 欄目順序、名稱、隱藏 | 頁面欄目管理 | 頁面設定／各欄目 › 顯示設定 | 自訂欄目新增內含分類與項目 |
| 圖片上傳、更換、取景、手機另設 | 圖片編輯器 | 相同功能，加上滑桿與鍵盤操作 | 上傳圖片隨發布一次寫入、取景裁切數值不變與重設 |
| 媒體庫 | 媒體 | 媒體庫（顯示使用位置，使用中的檔案不能刪） | 媒體庫使用位置與保護 |
| 預覽 | 簡化預覽 | 正式前台模板，電腦／手機 | 每位老師預覽都能產生、`/__layout.js` 的 `compare()` |
| 版本回復 | 無 | 更多操作 › 歷史版本 | 歷史版本載入後才發布 |
| 多人同時編輯 | 後存的可能失敗 | 自動合併不同欄位，同欄位並列選擇 | 不同欄位的他人修改自動合併、同一欄位衝突可選擇 |
| 權限 | GitHub 儲存庫權限 | 相同，由 GitHub 伺服器端把關 | 只讀帳號不能修改 |

## 已知缺口

- PDF 標準課程表匯入：原本後台就沒有這個功能，本次未新增
- 內文編輯：舊版有所見即所得與 Markdown 兩種模式，新版只有 Markdown（含工具列與預覽）。需要所見即所得時請用舊版

## 欄位對照

<!-- 欄位對照：由 tests/admin/mapping.mjs 產生 -->

| 模組 | 舊入口（同一表單由上往下捲動） | 資料鍵與型別 | 新入口 |
|---|---|---|---|
| 最新消息 | 標題 | `title` string | 文章內容 |
| 最新消息 | 發布日期 | `date` datetime | 文章內容 |
| 最新消息 | 分類 | `category` select | 文章內容 |
| 最新消息 | 封面圖片 | `cover` image-editor | 封面圖片 |
| 最新消息 | 摘要 | `summary` text | 文章內容 |
| 最新消息 | 內文 | `body` markdown | 文章內容 |
| 師資資料 | 姓名 | `name` string | 基本資料 |
| 師資資料 | 英文姓名 | `name_en` string | 基本資料 |
| 師資資料 | 職稱 | `title` string | 基本資料 |
| 師資資料 | 專業領域 | `specialty` string | 基本資料 |
| 師資資料 | 學歷 | `education` list | 基本資料 |
| 師資資料 | 個人簡介 | `bio` text | 照片與簡介 |
| 師資資料 | 公開聯絡方式或連結 | `links` list<br>內含：label(string)、url(string) | 基本資料 |
| 師資資料 | 列表排序 | `order` number | 基本資料 |
| 師資資料 | 在前台隱藏這位老師 | `hidden` boolean | 基本資料 |
| 師資資料 | 照片 | `photo` image | 照片與簡介 |
| 師資資料 | 照片構圖 | `photo_crop` photo-crop | 照片與簡介 |
| 師資資料 | 第二張照片（列表滑鼠移上去時顯示） | `photo_hover` image-editor | 照片與簡介 |
| 師資資料 | 精選影片（已停用） | `video` hidden | 不顯示，原樣保留 |
| 師資資料 | 欄目管理（順序、名稱、顯示） | `section_layout` section-manager | 頁面設定 |
| 師資資料 | 作品列表：分類管理 | `credits_categories` category-manager | 作品管理 › 分類管理 |
| 師資資料 | 作品列表 | `works` list<br>內含：title(string)、year(string)、type(string)、category(category-select)、role(string)、platform(string)、note(string)、awards(list)、image(cover-editor)、video(string)、featured(boolean)、featured_order(number)、descriptive(boolean)、hidden(boolean)、raw(text) | 作品管理 |
| 師資資料 | 教學與專業經歷：分類管理（選用） | `experience_categories` category-manager | 教學與專業經歷 › 分類管理 |
| 師資資料 | 教學與專業經歷 | `experience` list<br>內含：org(string)、role(string)、start(string)、end(string)、current(boolean)、detail(text)、category(category-select)、hidden(boolean) | 教學與專業經歷 |
| 師資資料 | 獲獎紀錄：分類管理（選用） | `awards_categories` category-manager | 獲獎紀錄 › 分類管理 |
| 師資資料 | 獲獎紀錄 | `awards` list<br>內含：year(string)、title(string)、category(category-select)、hidden(boolean) | 獲獎紀錄 |
| 師資資料 | 產學計畫：分類管理（選用） | `projects_categories` category-manager | 產學計畫 › 分類管理 |
| 師資資料 | 產學計畫 | `projects` list<br>內含：year(string)、title(string)、funder(string)、role(string)、category(category-select)、hidden(boolean)、raw(text) | 產學計畫 |
| 師資資料 | 研究論文：分類管理 | `papers_categories` category-manager | 研究論文 › 分類管理 |
| 師資資料 | 研究論文 | `papers` list<br>內含：category(category-select)、citation(text)、hidden(boolean) | 研究論文 |
| 師資資料 | 教學指導：分類管理（選用） | `teaching_categories` category-manager | 教學指導 › 分類管理 |
| 師資資料 | 教學指導 | `teaching` list<br>內含：year(string)、works(list)、type(string)、role(string)、category(category-select)、hidden(boolean) | 教學指導 |
| 師資資料 | 專業證照：分類管理（選用） | `licenses_categories` category-manager | 專業證照 › 分類管理 |
| 師資資料 | 專業證照 | `licenses` list<br>內含：text(string)、category(category-select)、hidden(boolean) | 專業證照 |
| 師資資料 | 專業服務：分類管理（選用） | `services_categories` category-manager | 專業服務 › 分類管理 |
| 師資資料 | 專業服務 | `services` list<br>內含：text(string)、category(category-select)、hidden(boolean) | 專業服務 |
| 師資資料 | 其他自訂欄目 | `custom_sections` list<br>內含：title(string)、id(auto-id)、body(text)、items(list)、categories(category-manager)、entries(list)、title(string)、year(string)、detail(text)、url(string)、link_label(string)、category(category-select)、hidden(boolean)、hidden(boolean) | 自訂欄目 |
| 師資資料 | 學生回饋 | `feedback` list<br>內含：name(string)、text(text)、demo(boolean)、hidden(boolean) | 學生回饋 |
| 師資資料 | 暫時關閉的欄目（舊） | `hidden_sections` hidden | 不顯示，原樣保留 |
| 師資資料 | 待確認事項（只在後台看得到，不顯示在網站） | `review_notes` text | 待確認事項 |
| 業師講座 | 姓名 | `name` string | 講者與講座 |
| 業師講座 | 現職 / 頭銜 | `title` string | 講者與講座 |
| 業師講座 | 專長簡述 | `specialty` string | 講者與講座 |
| 業師講座 | 所屬分類（可複選） | `roles` select | 講者與講座 |
| 業師講座 | 照片 | `photo` image | 照片 |
| 業師講座 | 照片構圖 | `photo_crop` photo-crop | 照片 |
| 業師講座 | 簡介 | `bio` text | 講者與講座 |
| 業師講座 | 授課學期 | `semester` string | 講者與講座 |
| 業師講座 | 排序 | `order` number | 講者與講座 |
| 作品預告 | 作品名稱 | `title` string | 作品資料 |
| 作品預告 | 年份 | `year` string | 作品資料 |
| 作品預告 | YouTube 網址 | `youtube` string | 影片與封面 |
| 作品預告 | 封面圖片 | `cover` image-editor | 影片與封面 |
| 作品預告 | 作品描述 | `description` text | 作品資料 |
| 作品預告 | 得獎紀錄 | `award` string | 作品資料 |
| 作品預告 | 類型 | `type` select | 作品資料 |
| 招生課程探索管理／主視覺 | 英文小標題 | `eyebrow` string | 標題與介紹 |
| 招生課程探索管理／主視覺 | 主標題第一行（暖白色） | `title1` string | 標題與介紹 |
| 招生課程探索管理／主視覺 | 主標題第二行（金色） | `title2` string | 標題與介紹 |
| 招生課程探索管理／主視覺 | 介紹文字 | `lead` text | 標題與介紹 |
| 招生課程探索管理／主視覺 | 主視覺照片 | `photos` gallery-editor | 主視覺照片 |
| 招生課程探索管理／主視覺 | 多張照片時自動輪播 | `autoplay` boolean | 主視覺照片 |
| 招生課程探索管理／四年學習歷程 | 四個年級（固定四張卡片，依序為大一到大四） | `years` list<br>內含：title(string)、en(string)、body(text)、tags(list)、photos(gallery-editor)、autoplay(boolean) | 四個年級 |
| 招生課程探索管理／專業領域與代表性課程 | 專業領域 | `tracks` list<br>內含：id(auto-id)、name(string)、en(string)、summary(string)、intro(text)、careers(string)、icon(select)、color(select)、photos(gallery-editor)、autoplay(boolean)、courses(list)、id(auto-id)、name(string)、desc(text)、points(text)、photos(gallery-editor)、hidden(boolean)、hidden(boolean) | 專業領域與課程 |
| 正式課程地圖（各屆課綱） | 入學年度（民國） | `year` string | 屆別與公開 |
| 正式課程地圖（各屆課綱） | 在前台公開顯示 | `published` boolean | 屆別與公開 |
| 正式課程地圖（各屆課綱） | 專業養成能力分類（順序對應課程的「能力分類」） | `abilities` list | 專業養成能力 |
| 正式課程地圖（各屆課綱） | 各類別應修學分（依序：共同科目必修、院訂專業必修、專業必修、專業選修、通識科目選修） | `required` list | 學分與畢業門檻 |
| 正式課程地圖（各屆課綱） | 畢業門檻 | `requirements` list | 學分與畢業門檻 |
| 正式課程地圖（各屆課綱） | 課程 | `courses` list<br>內含：id(auto-id)、name(string)、english(string)、code(string)、year(select)、sem(select)、cat(select)、credits(number)、hours(number)、star(boolean)、abilities(select) | 課程 |
| 頁面內容／全站設定 | 分享預覽圖 | `og_image` image | 分享與社群 |
| 頁面內容／全站設定 | Facebook 連結 | `facebook` string | 分享與社群 |
| 頁面內容／全站設定 | Instagram 連結 | `instagram` string | 分享與社群 |
| 頁面內容／全站設定 | YouTube 頻道連結 | `youtube_channel` string | 分享與社群 |
| 頁面內容／全站設定 | LINE 官方帳號連結 | `line` string | 分享與社群 |
| 頁面內容／首頁 | 首頁背景影片 | `hero_video` file | 首頁主視覺 |
| 頁面內容／首頁 | 首頁背景圖片 | `hero_image` image-editor | 首頁主視覺 |
| 頁面內容／首頁 | 標語第一行 | `hero_line1` string | 首頁主視覺 |
| 頁面內容／首頁 | 標語第二行 | `hero_line2` string | 首頁主視覺 |
| 頁面內容／首頁 | 關於系所 標題 | `about_title` string | 關於系所 |
| 頁面內容／首頁 | 關於系所 第一段 | `about_p1` text | 關於系所 |
| 頁面內容／首頁 | 關於系所 第二段 | `about_p2` text | 關於系所 |
| 頁面內容／首頁 | 數字亮點 | `stats` list<br>內含：num(string)、label(string) | 關於系所 |
| 頁面內容／首頁 | 學習優勢 標題 | `features_title` string | 學習優勢 |
| 頁面內容／首頁 | 學習優勢 | `features` list<br>內含：image(image-editor)、icon(string)、title(string)、desc(text) | 學習優勢 |
| 頁面內容／首頁 | 底部招生區 背景圖 | `cta_image` image-editor | 底部招生區 |
| 頁面內容／首頁 | 底部招生區 標題 | `cta_title` string | 底部招生區 |
| 頁面內容／首頁 | 底部招生區 說明 | `cta_desc` text | 底部招生區 |
| 頁面內容／學系簡介 | 頁面頂部背景圖 | `hero_image` image-editor | 頁面頂部 |
| 頁面內容／學系簡介 | 頁面英文副標題 | `hero_subtitle` string | 頁面頂部 |
| 頁面內容／學系簡介 | 頁面標題 | `hero_title` string | 頁面頂部 |
| 頁面內容／學系簡介 | 理念區塊英文標題 | `philosophy_subtitle` string | 辦學理念 |
| 頁面內容／學系簡介 | 理念標題 | `philosophy_title` string | 辦學理念 |
| 頁面內容／學系簡介 | 理念說明 | `philosophy_text` text | 辦學理念 |
| 頁面內容／學系簡介 | 理念區塊圖片 | `philosophy_image` image-editor | 辦學理念 |
| 頁面內容／學系簡介 | 理念區塊影片 | `philosophy_video` file | 辦學理念 |
| 頁面內容／學系簡介 | 教育目標英文副標題 | `goals_subtitle` string | 教育目標 |
| 頁面內容／學系簡介 | 教育目標標題 | `goals_title` string | 教育目標 |
| 頁面內容／學系簡介 | 教育目標（四項） | `goals` list<br>內含：num(string)、title(string)、desc(text) | 教育目標 |
| 頁面內容／學系簡介 | 歷史沿革英文副標題 | `history_subtitle` string | 歷史沿革 |
| 頁面內容／學系簡介 | 歷史沿革標題 | `history_title` string | 歷史沿革 |
| 頁面內容／學系簡介 | 歷史沿革（各年份） | `history` list<br>內含：year(string)、event(string)、desc(text) | 歷史沿革 |
| 頁面內容／師資頁面文字 | 頁面頂部背景圖 | `hero_image` image-editor | 頁面頂部 |
| 頁面內容／師資頁面文字 | 頁面英文副標題 | `hero_subtitle` string | 頁面頂部 |
| 頁面內容／師資頁面文字 | 頁面標題 | `hero_title` string | 頁面頂部 |
| 頁面內容／師資頁面文字 | 師資介紹文字 | `intro` text | 頁面頂部 |
| 頁面內容／師資頁面文字 | 業師區塊英文副標題 | `mentors_subtitle` string | 業師區塊 |
| 頁面內容／師資頁面文字 | 業師區塊標題 | `mentors_title` string | 業師區塊 |
| 頁面內容／師資頁面文字 | 業師說明第一段 | `mentors_p1` text | 業師區塊 |
| 頁面內容／師資頁面文字 | 業師說明第二段 | `mentors_p2` text | 業師區塊 |
| 頁面內容／師資頁面文字 | 業師專業領域標籤 | `mentor_roles` list | 業師區塊 |
| 頁面內容／設備環境 | 頁面頂部背景圖 | `hero_image` image-editor | 頁面頂部 |
| 頁面內容／設備環境 | 頁面英文副標題 | `hero_subtitle` string | 頁面頂部 |
| 頁面內容／設備環境 | 頁面標題 | `hero_title` string | 頁面頂部 |
| 頁面內容／設備環境 | 頁面說明 | `intro` text | 頁面頂部 |
| 頁面內容／設備環境 | 設備項目 | `facilities` list<br>內含：image(image-editor)、name(string)、desc(text)、tags(list) | 空間與設備 |
| 頁面內容／設備環境 | 底部 CTA 標題 | `cta_title` string | 底部區塊 |
| 頁面內容／設備環境 | 底部 CTA 說明 | `cta_desc` text | 底部區塊 |
| 頁面內容／招生資訊 | 頁面頂部背景圖 | `hero_image` image-editor | 頁面頂部 |
| 頁面內容／招生資訊 | 頁面英文副標題 | `hero_subtitle` string | 頁面頂部 |
| 頁面內容／招生資訊 | 頁面標題 | `hero_title` string | 頁面頂部 |
| 頁面內容／招生資訊 | 招生說明 | `intro` text | 頁面頂部 |
| 頁面內容／招生資訊 | 入學管道 | `channels` list<br>內含：title(string)、period(string)、audience(string)、quota(string)、desc(text)、scoring(text)、dates(text)、steps(list)、link(string) | 入學管道 |
| 頁面內容／招生資訊 | 入學管道備註 | `channels_note` text | 入學管道 |
| 頁面內容／招生資訊 | FAQ 英文副標題 | `faq_subtitle` string | 常見問題 |
| 頁面內容／招生資訊 | FAQ 標題 | `faq_title` string | 常見問題 |
| 頁面內容／招生資訊 | 常見問題 | `faqs` list<br>內含：q(string)、a(text) | 常見問題 |
| 頁面內容／招生資訊 | 聯絡區塊英文副標題 | `contact_subtitle` string | 聯絡資訊 |
| 頁面內容／招生資訊 | 聯絡區塊標題 | `contact_title` string | 聯絡資訊 |
| 頁面內容／招生資訊 | 地址 | `address` string | 聯絡資訊 |
| 頁面內容／招生資訊 | 電話 | `phone` string | 聯絡資訊 |
| 頁面內容／招生資訊 | Email | `email` string | 聯絡資訊 |
