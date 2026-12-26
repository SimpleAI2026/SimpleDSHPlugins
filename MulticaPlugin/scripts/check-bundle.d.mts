export interface BundleText {
  hostCode: string;
  clientCode: string;
  shared: Record<string, string>;
}
export function assertBundleText(bundle: BundleText): void;
export function checkBundles(): true;
