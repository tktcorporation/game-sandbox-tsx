import { PerspectiveCamera, Vector3 } from "three";

// Use the visible overview control, then project the west crossing for a real
// pointer click. The old orthographic conversion missed by several buildings.
export const westCrossing = (page) => overviewPoint(page, -22, 12).then(({ x, y }) => page.mouse.click(x, y));
export async function overviewPoint(page, x, z) {
  await page.getByRole("button", { name: "街全体を表示" }).press("Enter");
  const rect = await page.locator(".tac-map canvas, section>div>canvas").last().boundingBox();
  const { width, height } = rect;
  const dock = await page.evaluate(() => document.querySelector(".tac aside")?.offsetWidth);
  const cam = new PerspectiveCamera(49, width / height, 0.15, 320);
  cam.position.set(0, 96, 31);
  cam.lookAt(0, 0, 0);
  cam.setViewOffset(width, height, dock ? Math.min(width * 0.4, dock + 16) / 2 : 0, 0, width, height);
  cam.updateMatrixWorld();
  const pt = new Vector3(x, 0, z).project(cam);
  return { x: rect.x + (width * (1 + pt.x)) / 2, y: rect.y + (height * (1 - pt.y)) / 2 };
}
