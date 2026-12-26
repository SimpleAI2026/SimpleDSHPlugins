import type { ScriptBookProfile, ScriptFormatKind } from '../../../shared/novel-script.ts';

export interface ScriptOutlineHeaderInput {
  durationText: string;
  targetWindowText: string;
  defaultEpisodes: number;
  formatName: string;
  independentNote: string;
  episodes: string[];
}

export function buildScriptOutlineHeader(input: ScriptOutlineHeaderInput): string {
  const lines = input.episodes.map((line, index) => `- 第${index + 1}集：${line}`).join('\n');
  return `## 时长与多集契约
- 单集时长：${input.durationText}（成片时长目标窗口 ${input.targetWindowText}）；${input.independentNote}
- 分集方式：默认规划 ${input.defaultEpisodes} 集多集结构；作者可在本文件修改总集数与各集分配，但单集目标时长档保持不变，续写仍一次只生成一集。
- 剧本格式契约：${input.formatName}（逐行语法与最小示例见设定目录下的文风基准文件；剧本管戏，正文不写分镜镜号表或视频生成提示词）。

## 分集大纲（默认 ${input.defaultEpisodes} 集）
${lines}`;
}

const SCENE_BEAT_FORMAT_SECTION = `## 格式契约与最小示例
格式契约：scene-beat（中文场号制扩展），每类元素分行书写、互不混排：
- 首行写一级标题，形如「# 第1集 标题」；每场开头写二级场景头「## 1-1 内 · 地点 · 夜」（场号按「集号-场序号」递增，内外景用「内」「外」或「内/外」，后接地点与时间/天气，用「 · 」分隔）。
- 动作拍行以「△」开头，一行写一个可见动作或环境变化（如「△ 她把怀表翻到背面，指腹擦过表盖内侧」）；只写摄影机能拍、演员能演的动作与状态，不写小说心理独白或镜头参数。
- 对白单行写「角色（可选提示）：台词」或「角色：台词」（提示放角色名后圆括号内，简短写动作或语气；台词不带引号）。
- 声音与屏幕字用行首方括号标记并写在同一行内：旁白/内心独白写「[VO] 角色：内容」，空间内画外声写「[OS] 角色：内容」，音效写「[SFX] 具体声音」，画面文字写「[画面文字] 屏幕显示的字」。非音乐剧不混用唱段标记。
- 每场至少有一个动作拍；跨时空直接切下一场场景头（可加「（回忆）」后缀标明闪回），少写转场词。
- 结尾收束：最后一行正文用完整句末标点（。！？…」』）结束，也可在其后单独一行写「（本集完）」（全剧最后一集可写「（全剧终）」）；所有圆括号、方括号与引号必须成对闭合。
- 禁用写法：正文不写分镜镜号表、景别参数表、视频生成提示词，不用 Markdown 的「> 」引用块当转场，不用「1. 」「- 」列表符号写场景头。

最小格式示例（仅示意行格式，正式正文按本章细纲另写人物与台词）：
# 第1集 示例片段
## 1-1 内 · 检修室 · 夜
△ 值班员把登记簿推回抽屉，抬手拧亮桌上的台灯。
值班员（停了一下）：你比约定时间早到了十分钟。
[VO] 值班员：这张单子，白天我见过一次。
[SFX] 走廊尽头传来铁门合拢声
（本集完）`;

const HOLLYWOOD_FORMAT_SECTION = `## 格式契约与最小示例
格式契约：hollywood-spec（好莱坞 Spec Script 元素映射），保留好莱坞推销剧本元素语义并适配 Markdown 逐行阅读：
- 场景头顶格写「INT. 地点 - 日」或「EXT. 地点 - 夜」（也可用「INT./EXT. 地点 - 日」，地点写中文或英文均可，如「INT. 废弃码头仓库 - 夜」）。遵循主场景原则：戏剧动作与目的连续的段落不因人物在屋内走动而拆新场景头。
- 动作段写现在时、主动语态的完整句子，段与段之间空一行；只写摄影机能拍、演员能演的内容（具体名词与动作动词，少用形容词副词）。人物首次出场在动作句里写明年龄与标志性动作特征，不在正文另附人物小传。
- 人物 cue（人物名提示）独立成行并整行加粗：「**角色名**」；说话者不在场景空间内写「**角色名 (V.O.)**」，在场景空间内但画面外写「**角色名 (O.S.)**」（V.O. 用于旁白/电话另一端/录音，O.S. 用于隔壁或门外声音）。
- 人物 cue 下一行可放一行短括注（如「（低声）」「（停下）」或「(beat)」，动词或状态为主，不超过 6 字，非必要不写），随后写对白；对白可连续跨多行，遇到空行即结束该人物本次台词块。
- 首尾与转场：正文可从独立一行「FADE IN:」开始，结尾单独一行写「FADE OUT.」（或正文句末标点后加「（本集完）」）；转场极少用，必须用时写「CUT TO:」，不加 Markdown「> 」前缀。
- 页分钟口径说明：西文 Courier 12、US Letter 窄栏版面的「1 页≈1 分钟」不直接套中文；中文稿按下方语速与动作拍预算估算时长，不手敲空格模拟窄栏。
- 禁用写法：不写「特写/CU/POV/推镜头」等镜头指令或景别参数表，不写分镜镜号表与视频生成提示词；心理活动一律外化为可见动作、表情停顿、道具状态或必要的 (V.O.)。

最小格式示例（仅示意行格式，正式正文按本章细纲替换人物与场景）：
FADE IN:

INT. 临海值班室 - 夜

守夜人（32）把窗锁扣紧，桌上的旧铁盒旁摆着一只冷掉的搪瓷杯。

**守夜人**
（抬头）
进来的人先把门带上。

**门外访客 (O.S.)**
门一关上，你就听不见港口的动静了。

守夜人没有回头，只把铁盒往自己手边拉近了一寸。
FADE OUT.`;

export interface ScriptStyleInput {
  heading: string;
  profile: ScriptBookProfile;
  minWordsPerChapter: number;
  speechBudget: string;
  rules: string[];
  musical?: boolean;
}

export function buildScriptStyle(input: ScriptStyleInput): string {
  const { profile } = input;
  const cps = profile.speechCharsPerSecond;
  const wps = profile.speechEnWordsPerSecond ?? [2.3, 3.0];
  const songCps = profile.songCharsPerSecond ?? [2.6, 3.3];
  const beat = profile.actionBeatSeconds;
  let formatSection = profile.format === 'hollywood-spec' ? HOLLYWOOD_FORMAT_SECTION : SCENE_BEAT_FORMAT_SECTION;
  if (input.musical && profile.format === 'scene-beat') {
    formatSection = formatSection
      .replace('非音乐剧不混用唱段标记。', '本模板为音乐歌舞剧：唱段行用行首「♪」开头，推荐写「♪ 角色：歌词」或「♪ 歌词」，每句歌词宜在 10 字以内并押韵；主歌推进剧情、副歌负责记忆点。')
      + '\n- 唱段时长按演唱语速单独估算，副歌因剧情重复出现属于正常修辞：确定性检查会把「♪」唱段行排除在重复段落与退化统计之外，但仍要求每次重复在动作、伴唱加入或人物处境上有可见变化，不整段空转凑秒数。';
  }

  const budgetSection = `## 目标时长窗口与字数/拍数预算
- 单集目标成片时长窗口：${profile.targetSeconds.min}–${profile.targetSeconds.max} 秒（时长档 ${profile.durationTier}）；作者可在总纲调整总集数，单集时长窗口保持不变。
- 篇幅下限：整集去空白总字符（含场景头、人物名与格式标记）不得低于 ${input.minWordsPerChapter} 字；低于该下限确定性检查报 length error 并阻断提交。
- 时长估算口径（本地确定性估算、非实测成片时长）：普通对白与行内 [VO]/[OS] 台词按剥离括号提示后的中文朗读字数 ÷ ${cps[0]}–${cps[1]} 字/秒折算（英文按 ${wps[0]}–${wps[1]} 词/秒）；动作拍按拍数 × ${beat[0]}–${beat[1]} 秒折算；唱段按 ${songCps[0]}–${songCps[1]} 字/秒折算；[画面文字] 按阅读速度另计。各项秒数区间相加得估算区间，估算中点落在目标窗口内不报告警，落在窗口外产生 duration warning 展示给作者裁决、不阻断提交。
- 本集写作预算建议：${input.speechBudget}。压稿先砍重复交代与过场寒暄，优先保留动作、筹码变化与关键反应。`;

  const rulesSection = `## 类型写作规则与禁忌
${input.rules.map((rule) => `- ${rule}`).join('\n')}`;

  const style = `# ${input.heading}\n\n${formatSection}\n\n${budgetSection}\n\n${rulesSection}\n`;
  return style;
}

export function buildScriptInstruction(
  profile: ScriptBookProfile,
  minWordsPerChapter: number,
  focus: string,
): string {
  const formatDesc = profile.format === 'hollywood-spec'
    ? 'hollywood-spec 好莱坞格式（INT./EXT. 场景头、现在时动作段、加粗人物 cue 与短括注对白块）'
    : 'scene-beat 中文场号格式（## 场景头、△ 动作拍、角色：台词与行首方括号标记）';
  return `按作者已保存的本章细纲、总纲与设定推进，承接已提交正文（本作品内即上一集已确认剧本）确立的事实与人物状态，只写本章（本集完整剧本），不越过细纲提前揭晓后集反转与结局。本集目标成片时长窗口为 ${profile.targetSeconds.min}–${profile.targetSeconds.max} 秒，去空白总字符不得低于 ${minWordsPerChapter} 字；严格遵循设定目录中文风基准的 ${formatDesc} 与字数/动作拍预算，正文只写可拍可演的场景、动作与对白，不写大段心理旁白或分镜镜号表。若细纲标注本集为终集，须收束主线与人物弧、不留硬造续集钩。${focus}`;
}
