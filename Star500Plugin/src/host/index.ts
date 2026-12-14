// Star500Plugin Host 半：本插件只提供 Web Client 面板「精选插件」，Host 侧不注册工具、路由或服务。
// Client 插件扫描依赖插件树中的行，因此 Host 半仍需存在并导出 apply。

export const name = 'star500';

export function apply(): void {
  // 无 Host 侧行为。
}

export default { name, apply };
