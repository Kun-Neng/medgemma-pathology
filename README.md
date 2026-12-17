# medgemma-pathology

以 [`llama.cpp`](https://github.com/ggml-org/llama.cpp) 的 `llama-server` 在本機載入 [MedGemma 2](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card) E4B，用 TypeScript 從全玻片病理影像（ Whole Slide Image ， WSI ）切出 tile 、逐張判讀是否有轉移腫瘤，最後彙整成依可疑程度排序的 `report.json` 。影像全程不離開本機。

這是部落格文章〈[用 llama.cpp 在本機執行 MedGemma 2：病理切片影像分析實作](https://kun-neng.github.io/2026/12/12/%E7%94%A8-llama-cpp-%E5%9C%A8%E6%9C%AC%E6%A9%9F%E5%9F%B7%E8%A1%8C-MedGemma-2-%E7%97%85%E7%90%86%E5%88%87%E7%89%87%E5%BD%B1%E5%83%8F%E5%88%86%E6%9E%90%E5%AF%A6%E4%BD%9C/)〉的範例程式，設定的原因與實測數據請見文章。

> **注意：** MedGemma 2 不是臨床等級的工具，輸出不可直接用於診斷或治療決策。本專案只適合研究、教學與工具開發，不能取代病理醫師判讀。

## 需求

- Node.js 22 以上
- `llama.cpp` （需包含 `llama-server` ；文章以 Windows 上 `winget install llama.cpp` 安裝的 Vulkan 版 build 12199 驗證）
- 約 7 GB 以上 VRAM 的顯示卡（實測 RTX 3060 Ti 8 GB ，整張卡用量約 6.9 GB ，含 Windows 桌面約 1.5 GB ）
- 磁碟空間約 8 GB （模型 6.6 GB 、測試切片 0.5 GB 、切出的 tile 0.5 GB ）

## 安裝

```bash
npm install
```

## 下載模型

使用 ggml-org 發布的 GGUF ，不需要登入 Hugging Face ：

```bash
mkdir models
curl -L -o models/medgemma-2-E4B-it-Q4_K_M.gguf https://huggingface.co/ggml-org/medgemma-2-E4B-it-GGUF/resolve/main/medgemma-2-E4B-it-Q4_K_M.gguf
curl -L -o models/mmproj-medgemma-2-E4B-it-BF16.gguf https://huggingface.co/ggml-org/medgemma-2-E4B-it-GGUF/resolve/main/mmproj-medgemma-2-E4B-it-BF16.gguf
```

Windows PowerShell 5.1 請改打 `curl.exe` 。想省約 0.4 GB VRAM 可以改用 `mmproj-medgemma-2-E4B-it-Q8_0.gguf` ，實測判讀結果相同。

## 啟動 llama-server

```bash
llama-server -m models/medgemma-2-E4B-it-Q4_K_M.gguf --mmproj models/mmproj-medgemma-2-E4B-it-BF16.gguf -c 8192 -np 1 -b 2048 -ub 2048 --image-min-tokens 1120 --image-max-tokens 1120 --reasoning-budget 0 --port 8080
```

以下參數都不能省略：

| 參數 | 原因 |
|------|------|
| `--image-min-tokens 1120 --image-max-tokens 1120` | 只設上限時， 512×512 的 tile 只會轉成約 115 個 token ，偽陽性較多 |
| `-b 2048 -ub 2048` | `-ub` 預設 512 ，小於單張影像的 1,120 個 token |
| `--reasoning-budget 0` | 請求中已關閉思考模式，模型仍會自行開始思考，把 `max_tokens` 用光 |

## 下載測試切片

[CAMELYON16](https://camelyon17.grand-challenge.org/Data/) 的 `tumor_091.tif` （ 521 MB ， CC0 授權）與病理醫師的腫瘤區域標註：

```bash
mkdir slides
curl -L -o slides/tumor_091.tif https://camelyon-dataset.s3.amazonaws.com/CAMELYON16/images/tumor_091.tif
curl -L -o slides/tumor_091.xml https://camelyon-dataset.s3.amazonaws.com/CAMELYON16/annotations/tumor_091.xml
```

CAMELYON16 在 MedGemma 2 的訓練資料中，只適合用來測試流程，不能用來評估準確度。

## 執行

```bash
# 1. 切出約 20 倍、512×512 、含組織的 tile （最後一個參數是第 0 層的 MPP ）
npx tsx tile-wsi.ts ./slides/tumor_091.tif ./tiles/tumor_091 0.25

# 2. 逐張送給 llama-server 判讀，結果寫入 tiles/tumor_091/report.json
npx tsx analyze-tiles.ts ./tiles/tumor_091
```

`tumor_091` 會切出 709 張 tile （約 22 秒），判讀全部約需 23 分鐘（ RTX 3060 Ti ，每張約 1.9 秒）。先試跑時，可以挑幾十張 tile 放到另一個資料夾。

| 檔案 | 說明 |
|------|------|
| `tile-wsi.ts` | 用 `sharp` 讀取金字塔 TIFF ，依 MPP 挑選接近 20 倍的層級，以 HSV 飽和度過濾玻片背景 |
| `analyze-tiles.ts` | 以 OpenAI SDK 呼叫 `llama-server` ，用 JSON Schema 限定輸出四種判讀結果，依可疑程度排序 |

`sharp` 能讀取標準的金字塔 TIFF （例如 CAMELYON16 的 `.tif` ）。 `.ndpi` 、 `.mrxs` 與 JPEG 2000 壓縮的 `.svs` 請先用 [QuPath](https://qupath.github.io/) 匯出成 OME-TIFF 。

## 評估腳本（ `eval/` ）

文章「實測結果」一節的數據由這些腳本產生。它們是實驗用的程式，和 `analyze-tiles.ts` 一樣連線到 port 8080 的 `llama-server` 。除非另外註明，都在專案根目錄執行。

### 抽樣測試（ 49 張 tile ）

| 腳本 | 用途 |
|------|------|
| `sample-tiles.ts` | 依標註抽出完全落在腫瘤區域內，以及與腫瘤相隔 4 張 tile 以上的正常 tile ，並寫出 `labels.json` |
| `score.ts` | 比對資料夾中的 `report.json` 與 `labels.json` ，計算腫瘤與正常 tile 的判讀正確數 |
| `probe.ts` | 送一張 tile ，印出 token 數、耗時與回應 |
| `replay.ts` | 以和 `analyze-tiles.ts` 相同的請求重送一張 tile ，印出原始輸出（包含 `reasoning_content` ） |
| `analyze-tiles-thinking.ts` | 開啟思考模式（ `max_tokens` 4096 ）的 `analyze-tiles.ts` ，對應文章表格的設定 D |

```bash
npx tsx eval/sample-tiles.ts slides/tumor_091.xml tiles/tumor_091 eval/tumor_091-sample 30 1024
npx tsx analyze-tiles.ts eval/tumor_091-sample
npx tsx eval/score.ts eval/tumor_091-sample
```

文章表格中各設定的結果保存在下列資料夾（ `labels.json` 與 `report.json` ； tile 影像未放進版本控制，可用上面的 `sample-tiles.ts` 重新抽出）。不需要啟動 `llama-server` ，就能用 `npx tsx eval/score.ts eval/run-A` 重算表格中的數字。

| 設定 | 結果 | 執行紀錄 | 伺服器紀錄 | 腫瘤 tile 判為陽性 | 正常 tile 判為陰性 |
|------|------|----------|------------|--------------------|--------------------|
| A ：未設定影像 token 數 | `eval/run-A/` | `eval/run-A.log` | `eval/server-A.log` | 19/19 | 27/30 |
| B ：文章採用的設定 | `eval/run-B/` | `eval/run-B.log` | `eval/server-budget0.log` | 19/19 | 29/30 |
| C ： B 改用 Q8_0 mmproj | `eval/run-C/` | `eval/run-C.log` | `eval/server-C.log` | 19/19 | 29/30 |
| D ： B 改開思考模式 | `eval/run-D/` | `eval/run-D.log` | `eval/server-D.log` | 19/19 | 21/27 （ 3 張失敗） |

| 其他腳本 | 用途 |
|----------|------|
| `tojpg.ts` | 把指定的 PNG 轉成 JPG （品質 88 ）並**刪除原檔**，用來縮小 tile 的檔案大小 |

### 整張切片

| 腳本 | 用途 |
|------|------|
| `slide-compare.ts` | 依標註中腫瘤區域占 tile 的比例分組，比較 `report.json` 的陽性 tile |
| `tile-ratio.ts` | 除錯用：印出標註腫瘤區域的座標範圍，以及 `report.json` 的前幾筆，確認 tile 座標與標註一致 |
| `neighbors-test.ts` | 依相鄰的陽性 tile 數重新排序，統計前 20 、 40 、 57 、 83 名中含腫瘤的 tile 數 |
| `neighbors-baseline.ts` | 原本依檔名排序時的同一項統計，作為比較基準 |

```bash
npx tsx eval/slide-compare.ts slides/tumor_091.xml tiles/tumor_091/report.json 1024
npx tsx eval/neighbors-test.ts
```

文章中整張切片的判讀結果（設定 B ， 709 張 tile ）保存在 `tiles/tumor_091/report.json` ，執行紀錄在 `eval/run-full.log` 、 `eval/server-full.log` 。 `neighbors-test.ts` 與 `neighbors-baseline.ts` 直接讀取這份 `report.json` ，不需要啟動 `llama-server` ；重新執行 `analyze-tiles.ts` 會覆蓋它。

### 網頁介面與自由問答

| 腳本 | 用途 |
|------|------|
| `freeform.ts` | 用一張 tile 自由問答 6 次，檢查回答中是否混入推理 |
| `freeform-tools.ts` | 同上，但請求附上 `llama-server` 網頁介面的兩個內建工具，重現「帶有工具時推理會寫進回答」的問題 |

### 病理報告結構化

以虛構的乳癌病理報告測試欄位擷取。檔名含 `nostage` 的版本，報告中刪除了「 pT2 pN1a 」的分期。

| 版本 | 做法 | 報告未寫分期時的結果 |
|------|------|----------------------|
| `report-extract.ts` | System prompt 只要求未記載填 null | 把腫瘤大小與淋巴結數填進 pT 、 pN |
| `report-extract-v2.ts` | 加上 pT 、 pN 的格式說明 | 回傳字串 `"null"` |
| `report-extract-v3.ts` | 再用 JSON Schema 的 `pattern` 限定格式（由 `make-v3.mjs` 產生） | 自行推算出報告中不存在的分期 |
| `report-extract-v4.ts` | v2 的 prompt ＋檢查擷取的文字是否出現在報告中 | 正確回傳 `null` （文章採用的做法） |

```bash
npx tsx eval/report-extract-nostage-v4.ts
```

## 授權

- MedGemma 2 模型：採用 [HAI-DEF 使用條款](https://developers.google.com/health-ai-developer-foundations/terms)，並須遵守[禁止用途政策](https://developers.google.com/health-ai-developer-foundations/prohibited-use-policy)，不是 Apache 2.0 。
- CAMELYON16 資料：CC0 。使用時請引用 Ehteshami Bejnordi B, et al. [Diagnostic Assessment of Deep Learning Algorithms for Detection of Lymph Node Metastases in Women With Breast Cancer](https://doi.org/10.1001/jama.2017.14585). JAMA. 2017;318(22):2199–2210.

`models/` 、 `slides/` 、 `tiles/` 與 `eval/` 中的影像都是可以重新下載或產生的大型檔案，不放進版本控制。判讀結果（ `report.json` ）與執行紀錄則會保留，因為重新執行的結果會隨 `llama.cpp` 版本而變。
