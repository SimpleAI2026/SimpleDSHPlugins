---
name: mycreator-image
description: Enrich user image/video prompts and select supported models, aspect ratios, resolutions, or reference-frame options via mycreator_models, mycreator_image, mycreator_video, and mycreator_task.
---

# MyCreator Media Generation Skill

When helping creators generate images or videos in DeepSeek Harness:

1. Call `mycreator_models` first when the available channel models or allowed resolutions / aspect ratios are not yet known.
2. Preserve explicit user requirements (subject, style, text, ratio, model, resolution, reference URLs, first/last frames). Enrich terse prompts with clear visual composition, lighting, and camera cues, keeping the user's original phrasing in `original_prompt`.
3. For `mycreator_image`, `n > 1` creates `n` independent durable tasks each with its own `submissionId`. Poll pending `submissionId` receipts with `mycreator_task(action="status", submission_id=...)` instead of calling `mycreator_image` again.
4. For `mycreator_video`, submit with `wait_seconds: 0` (or short wait) and follow up with `mycreator_task(action="status", task_id=...)`. Never fabricate video or image URLs on failure.
5. Never ask the user to paste raw API keys into chat; direct them to the MyCreator Console Channel Settings or DSH profile config (`cordis.patch.yml` / environment variables).
