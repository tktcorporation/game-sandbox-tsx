import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 670 } });
  page.on("pageerror", console.error);
  await page.route("**/model-test", (route) =>
    route.fulfill({ contentType: "text/html", body: '<body style="margin:0">' }),
  );
  await page.goto("http://localhost:3000/model-test");
  const stats = await page.evaluate(async () => {
    const { robot } = await import("/robot.js");
    const T = await import(
      (await (await fetch("/robot.js")).text()).match(/from ["'](.*?three\.js.*?)["']/)[1]
    );
    const scene = new T.Scene();
    const cam = new T.PerspectiveCamera(38, 1600 / 670, 0.03, 100);
    const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.setSize(1600, 670);
    document.body.append(renderer.domElement);
    scene.background = new T.Color(0x374559);
    scene.add(new T.HemisphereLight(0xc0dafe, 0xeeae87, 1.5));
    const sun = new T.DirectionalLight(0xffddbe, 3);
    sun.position.set(-10, 5, -5);
    scene.add(sun);
    const rim = new T.DirectionalLight(0x4deaf7, 5);
    rim.position.set(3, 4, 6);
    scene.add(rim);
    scene.add(new T.GridHelper(20, 30));
    for (const [i, type] of ["Sentinel", "Bastion", "Hound", "Wisp", "Anchor"].entries()) {
      const m = robot(type, i === 0);
      scene.add(m);
      m.update(
        { x: [2.75, 0.85, -1.2, -1.25, -2.8][i], z: 0, y: type === "Wisp" ? 1.4 : 0, hp: 100, yaw: -0.47 },
        0.1,
      );
    }
    cam.position.set(0, 1.5, -4.5);
    cam.lookAt(0, 1.15, 0);
    renderer.render(scene, cam);
    return renderer.info.render;
  });
  console.log(stats);
  await page.screenshot({ path: "/tmp/keep-bots.png" });
} finally {
  await browser.close();
}
