# MiniMax 生图方法（Token Plan CN）

## 配置来源

`~/.config/opencode/opencode.json` 中的 `minimax` provider：

- key：`sk-cp-...`（Token Plan 订阅密钥，非按量付费 `sk-api-...`）
- baseURL：`https://api.minimaxi.com/anthropic/v1`（国内区 CN）

要点：

- Token Plan 覆盖 MiniMax 全系列（M3 / M2.7 / 图像 / 语音），生图可用。
- 少数模型暂不支持（MiniMax H3、声音设计、极速声音克隆等）。
- 密钥格式 `sk-cp-` = CN 区，务必用 `api.minimaxi.com`，不要用国际区 `api.minimax.io`。

## 调用生图 API（已验证成功）

端点：`POST https://api.minimaxi.com/v1/image_generation`
模型：`image-01`

```bash
curl -X POST "https://api.minimaxi.com/v1/image_generation" \
  -H "Authorization: Bearer sk-cp-dhSNdT-...你配置里的key..." \
  -H "Content-Type: application/json" \
  -d '{
    "model": "image-01",
    "prompt": "一只可爱的猫",
    "aspect_ratio": "16:9",
    "response_format": "url",
    "n": 1,
    "prompt_optimizer": true
  }'
```

返回：

```json
{
  "data": { "image_urls": ["https://..."] },
  "metadata": { "failed_count": "0", "success_count": "1" },
  "base_resp": { "status_code": 0, "status_msg": "success" }
}
```

## 参数说明

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `model` | 是 | 固定 `image-01` |
| `prompt` | 是 | 文本描述，≤1500 字符 |
| `aspect_ratio` | 否 | `1:1`(1024×1024)、`16:9`(1280×720)、`4:3`(1152×864)、`3:2`(1248×832)、`2:3`(832×1248)、`3:4`(864×1152)、`9:16`(720×1280)、`21:9`(1344×576)，默认 `1:1` |
| `width` / `height` | 否 | 512–2048，需为 8 的倍数，须同时提供；与 `aspect_ratio` 同时给时 `aspect_ratio` 优先 |
| `response_format` | 否 | `url`（默认，24 小时过期）或 `base64` |
| `seed` | 否 | 随机种子，同种子同参数可复现 |
| `n` | 否 | 生成数量，1–9，默认 1 |
| `prompt_optimizer` | 否 | 自动优化提示词，默认 `false` |

## 图生图（参考图）

在请求体加 `subject_reference`，单次仅支持一张参考图，用于保持主体特征一致：

```bash
curl -X POST "https://api.minimaxi.com/v1/image_generation" \
  -H "Authorization: Bearer sk-cp-...你配置里的key..." \
  -H "Content-Type: application/json" \
  -d '{
    "model": "image-01",
    "prompt": "女孩站在图书馆窗边，望向远方",
    "aspect_ratio": "16:9",
    "subject_reference": [
      { "type": "character", "image_file": "https://example.com/ref.jpg" }
    ],
    "response_format": "url"
  }'
```

## 官方 CLI 方式（更适合 agent）

```bash
npm install -g mmx-cli
mmx auth login --api-key sk-cp-...   # 建议在本地终端自行登录，别把 key 贴给 agent
mmx image generate --prompt "赛博朋克城市夜景" --aspect-ratio 16:9
mmx quota                            # 查看额度
```

- 图片默认存当前工作目录。
- `--out` 指定单个输出路径，`--out-dir` 指定批量输出目录。
- `mmx --version` 验证安装；要求 Node.js 18+。

## 在 opencode 内使用

opencode 无内置生图工具，用 bash 调用上面的 `curl`，或安装 `mmx` 后让 agent 调 `mmx image generate`。

## 状态码

| status_code | 含义 |
| --- | --- |
| 0 | 请求成功 |
| 1002 | 触发限流，稍后重试 |
| 1004 | 账号鉴权失败，检查 API Key |
| 1008 | 账户余额不足 |
| 1026 | prompt 含敏感内容 |
| 2013 | 入参无效 |
| 2049 | 无效 API Key |
