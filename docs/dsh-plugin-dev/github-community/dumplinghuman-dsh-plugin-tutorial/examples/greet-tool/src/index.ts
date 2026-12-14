/**
 * greet-tool —— 《DeepSeek Harness 插件开发教程》示例插件
 *
 * 一个带配置的 greet 工具：模型可以调用 `greet` 工具，按配置的问候语
 * 向指定的人打招呼。演示了 DSH 插件的三个基本能力：
 *   1. 声明依赖（inject: ['tools']）
 *   2. 定义配置（Config + Schemastery schema）
 *   3. 注册工具（ctx.tools.register + defineTool）
 */
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'

export const name = 'greet-tool'

/** 声明依赖：tools 服务就绪后，apply 才会被调用 */
export const inject = ['tools']

/** 插件配置：默认值写在 schema 中，用户可在 cordis.yml 覆盖 */
export interface Config {
  /** 问候语模板，{name} 会被替换为被问候者的名字 */
  greeting: string
  /** 是否把问候语转成大写 */
  uppercase: boolean
}

export const Config: Schema<Config> = Schema.object({
  greeting: Schema.string().default('Hello'),
  uppercase: Schema.boolean().default(false),
})

export function apply(ctx: Context, config: Config) {
  ctx.tools.register(defineTool({
    name: 'greet',
    description: 'Greet someone by name.',
    parameters: {
      name: { type: 'string', required: true, description: 'The name to greet' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      let message = `${config.greeting}, ${args.name}!`
      if (config.uppercase) message = message.toUpperCase()
      return message
    },
  }))
}
