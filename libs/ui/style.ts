/** 把公共样式里的 __SCOPE__ 占位换成插件名。 */
export function scopeCss(css: string, scope: string): string {
  return css.replaceAll('__SCOPE__', scope);
}

const styleOwners = new WeakMap<HTMLElement, Set<object>>();

/** 注入插件样式；同一标签被多次注入时，最后一个持有者释放后才移除。 */
export function installStyle({ id, plugin, css }: { id: string; plugin: string; css: string }): () => void {
  if (typeof document === 'undefined') return () => {};
  let tag = document.getElementById(id);
  if (!tag) {
    tag = document.createElement('style');
    tag.id = id;
    tag.dataset.plugin = plugin;
    document.head.appendChild(tag);
  }
  tag.textContent = css;
  const element = tag;
  const owner = {};
  const owners = styleOwners.get(element) ?? new Set<object>();
  styleOwners.set(element, owners);
  owners.add(owner);
  return () => {
    owners.delete(owner);
    if (owners.size === 0) element.remove();
  };
}
