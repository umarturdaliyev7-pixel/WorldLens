/** Entry-level phones and laptops: draw fewer pixels and do not animate for decoration. */
export function isLowPower(): boolean {
  const { hardwareConcurrency = 8, deviceMemory = 8 } = navigator as Navigator & { deviceMemory?: number };
  return hardwareConcurrency <= 2 || deviceMemory <= 4;
}
