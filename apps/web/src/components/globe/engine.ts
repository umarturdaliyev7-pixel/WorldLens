import type * as C from "cesium";
import { isLowPower } from "@/lib/device";
import type { City, Place } from "@/lib/types";
import type { Visit } from "@/lib/visits";
import { aheadLevel, tilesAround } from "./ahead";
import type { Borders } from "./borders";
import type { CesiumApi } from "./load-cesium";

export type MapLayer = "satellite" | "daynight" | "night";

/** An extra picture of the Earth on top of the chosen layer. Solid ones cover the map, the others let it show through. */
export interface Overlay {
  url: string;
  maxLevel: number;
  solid: boolean;
}

export interface GlobeOptions {
  layer: MapLayer;
  reducedMotion: boolean;
  onPickPlace(id: string): void;
  onPickCity(city: City): void;
  onPickSurface(lat: number, lng: number): void;
  onReady(): void;
}

const EARTH_RADIUS = 6378137;
/** Between these heights in metres the darkened ground takes the place of the city lights. */
const LIGHTS_ABOVE = 760_000;
const NO_LIGHTS = 190_000;
const SATELLITE = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg";
const SATELLITE_LEVELS = 14;
const ACCENT = "#ffcb7d";

/** The explore map: a framework-free wrapper around CesiumJS. React only creates it and calls its methods. */
export class GlobeEngine {
  private widget: C.CesiumWidget;
  private layer: MapLayer = "satellite";
  private layers!: Record<"day" | "detail" | "night", C.ImageryLayer>;
  private overlay: C.ImageryLayer | null = null;
  private placePoints: C.PointPrimitiveCollection;
  private visitPoints: C.PointPrimitiveCollection;
  private labels: C.BillboardCollection;
  private font: string;
  private highlight: C.Entity[] = [];
  private pin: C.Entity | null = null;
  private cities: City[] = [];
  private lowPower = isLowPower();
  private disposers: (() => void)[] = [];
  private destroyed = false;

  constructor(
    private C: CesiumApi,
    container: HTMLElement,
    private options: GlobeOptions,
  ) {
    this.widget = new C.CesiumWidget(container, {
      baseLayer: false,
      skyBox: false,
      shouldAnimate: true,
      showRenderLoopErrors: false,
      creditContainer: document.createElement("div"), // sources are credited in the page itself
      mapProjection: new C.WebMercatorProjection(),
      msaaSamples: this.lowPower ? 1 : 4,
      targetFrameRate: this.lowPower ? 30 : undefined,
      requestRenderMode: true, // draw only when something changed
      maximumRenderTimeChange: 30,
      contextOptions: { webgl: { alpha: true, powerPreference: "high-performance" } },
    });
    const { scene, clock } = this.widget;
    clock.currentTime = C.JulianDate.now();
    this.widget.resolutionScale = this.lowPower ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);

    scene.backgroundColor = C.Color.TRANSPARENT;
    if (scene.sun) scene.sun.show = false;
    if (scene.moon) scene.moon.show = false;
    scene.highDynamicRange = false;
    scene.fog.enabled = false;
    scene.globe.baseColor = C.Color.fromCssColorString("#0a1d3f");
    scene.globe.showGroundAtmosphere = true;
    // Cesium turns the night into day when the camera comes near. Here a dark city stays dark.
    scene.globe.lightingFadeOutDistance = 0;
    scene.globe.lightingFadeInDistance = 1;
    if (this.lowPower) scene.globe.maximumScreenSpaceError = 3;
    if (scene.skyAtmosphere) {
      scene.skyAtmosphere.brightnessShift = 0.05;
      scene.skyAtmosphere.saturationShift = 0.1;
    }

    const control = scene.screenSpaceCameraController;
    control.minimumZoomDistance = 1500;
    control.maximumZoomDistance = EARTH_RADIUS * 7;
    control.enableLook = false;

    this.placePoints = scene.primitives.add(new C.PointPrimitiveCollection());
    this.visitPoints = scene.primitives.add(new C.PointPrimitiveCollection());
    this.labels = scene.primitives.add(new C.BillboardCollection());
    this.font = getComputedStyle(container).fontFamily;

    this.addImagery();
    this.setLayer(options.layer);
    this.disposers.push(scene.preRender.addEventListener(() => this.mixLights()));
    this.bindInput();
    // From space nothing comes from this server yet. One small picture opens the connection, which takes a second or two, before it is needed.
    this.fetchTile(0, 0, 0);

    this.home(0);
    this.watchTiles();
  }

  private addImagery() {
    const { C } = this;
    const { imageryLayers } = this.widget.scene;
    const add = (provider: C.ImageryProvider, options: C.ImageryLayer.ConstructorOptions = {}) => {
      const layer = new C.ImageryLayer(provider, options);
      imageryLayers.add(layer);
      return layer;
    };
    const gibs = (id: string) =>
      new C.UrlTemplateImageryProvider({
        url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${id}/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpg`,
        maximumLevel: 8,
        tilingScheme: new C.WebMercatorTilingScheme(),
      });

    // Bundled low-resolution Earth: covers the poles and works when tile servers do not answer.
    C.TileMapServiceImageryProvider.fromUrl(C.buildModuleUrl("Assets/Textures/NaturalEarthII"))
      .then((provider) => {
        if (this.destroyed) return;
        imageryLayers.add(new C.ImageryLayer(provider), 0);
        this.render();
      })
      .catch(() => {});

    this.layers = {
      day: add(gibs("BlueMarble_ShadedRelief_Bathymetry")),
      detail: add(
        new C.UrlTemplateImageryProvider({ url: SATELLITE, maximumLevel: SATELLITE_LEVELS }),
        { minimumTerrainLevel: 6 },
      ),
      night: add(gibs("VIIRS_CityLights_2012")),
    };
  }

  setLayer(layer: MapLayer) {
    const { globe } = this.widget.scene;
    const { day, detail, night } = this.layers;
    const live = layer === "daynight";
    this.layer = layer;
    globe.enableLighting = live;
    globe.dynamicAtmosphereLighting = live;
    globe.dynamicAtmosphereLightingFromSun = live;
    if (this.widget.scene.skyAtmosphere) this.widget.scene.skyAtmosphere.perFragmentAtmosphere = false;
    day.brightness = live ? 1.25 : layer === "night" ? 0.45 : 1.1;
    day.saturation = 1.15;
    detail.brightness = layer === "night" ? 0.4 : 1;
    night.dayAlpha = live ? 0 : 1;
    night.nightAlpha = 1;
    night.brightness = live ? 3.2 : 1.4; // the night side is lit at 30%, bring the lights back up
    this.mixLights();
    this.render();
  }

  /** The picture of the city lights is coarse and turns white close to a city. There the ground itself, darkened, replaces it. */
  private mixLights() {
    const { detail, night } = this.layers;
    const way = Math.min(1, Math.max(0, (LIGHTS_ABOVE - this.widget.camera.positionCartographic.height) / (LIGHTS_ABOVE - NO_LIGHTS)));
    const close = way * way * (3 - 2 * way);
    night.alpha = 1 - close;
    night.show = this.layer !== "satellite" && close < 1;
    detail.show = this.layer !== "night" || close > 0;
  }

  setOverlay(overlay: Overlay | null) {
    const { C } = this;
    const { imageryLayers } = this.widget.scene;
    if (this.overlay) imageryLayers.remove(this.overlay);
    this.overlay = null;
    if (overlay) {
      this.overlay = new C.ImageryLayer(new C.UrlTemplateImageryProvider({ url: overlay.url, maximumLevel: overlay.maxLevel, tilingScheme: new C.WebMercatorTilingScheme() }), { alpha: overlay.solid ? 1 : 0.85 });
      imageryLayers.add(this.overlay);
    }
    this.render();
  }

  /** Draws all borders once as thin lines. */
  setBorders(borders: Borders) {
    if (this.destroyed) return;
    const { C } = this;
    const lines = this.widget.scene.primitives.add(new C.PolylineCollection()) as C.PolylineCollection;
    const material = C.Material.fromType("Color", { color: C.Color.fromCssColorString("#dbe8ff").withAlpha(0.45) });
    for (const line of borders.lines.coordinates) {
      if (line.length < 2) continue;
      lines.add({ positions: C.Cartesian3.fromDegreesArray(line.flatMap(([x, y]) => [x, y])), width: 1, material });
    }
    this.render();
  }

  setCities(cities: City[]) {
    this.cities = cities;
    this.updateLabels();
  }

  setPlaces(places: Place[]) {
    const { C } = this;
    this.placePoints.removeAll();
    const nearby = new C.DistanceDisplayCondition(0, 7e6);
    [...places].sort((a, b) => b.views - a.views).forEach((p, rank) => {
      this.placePoints.add({
        id: { place: p.id },
        position: C.Cartesian3.fromDegrees(p.lng, p.lat, 100),
        pixelSize: 8,
        color: C.Color.fromCssColorString(ACCENT),
        outlineColor: C.Color.fromCssColorString("#050b1c").withAlpha(0.75),
        outlineWidth: 2,
        scaleByDistance: new C.NearFarScalar(1e6, 1.15, 2.5e7, 0.6),
        // From space only the best-known places show, the rest appear on the way down.
        distanceDisplayCondition: rank < 60 ? undefined : nearby,
      });
    });
    this.render();
  }

  /** Where this person has been: larger dots in a colour of their own, seen from everywhere */
  setVisits(visits: Visit[]) {
    const { C } = this;
    this.visitPoints.removeAll();
    for (const v of visits)
      this.visitPoints.add({
        id: v.place ? { place: v.place } : undefined,
        position: C.Cartesian3.fromDegrees(v.longitude, v.latitude, 200),
        pixelSize: 13,
        color: C.Color.fromCssColorString("#7ee0c3"),
        outlineColor: C.Color.WHITE,
        outlineWidth: 2,
        scaleByDistance: new C.NearFarScalar(1e6, 1.15, 2.5e7, 0.75),
      });
    this.render();
  }

  select(feature: ReturnType<Borders["byCode"]>) {
    const { C } = this;
    this.highlight.forEach((e) => this.widget.entities.remove(e));
    this.highlight = [];
    if (feature) {
      const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
      const accent = C.Color.fromCssColorString(ACCENT);
      const ring = (r: number[][]) => C.Cartesian3.fromDegreesArray(r.flatMap(([x, y]) => [x, y]));
      for (const [outer, ...holes] of polygons) {
        this.highlight.push(
          this.widget.entities.add({
            polygon: {
              hierarchy: new C.PolygonHierarchy(ring(outer), holes.map((h) => new C.PolygonHierarchy(ring(h)))),
              material: accent.withAlpha(0.16),
              height: 0,
              arcType: C.ArcType.GEODESIC,
            },
            polyline: { positions: ring(outer), width: 2, material: accent, arcType: C.ArcType.NONE },
          }),
        );
      }
    }
    this.render();
  }

  setPin(at: { lat: number; lng: number } | null) {
    const { C } = this;
    if (this.pin) this.widget.entities.remove(this.pin);
    this.pin = at
      ? this.widget.entities.add({
          position: C.Cartesian3.fromDegrees(at.lng, at.lat, 200),
          point: { pixelSize: 14, color: C.Color.WHITE, outlineColor: C.Color.fromCssColorString(ACCENT), outlineWidth: 4 },
        })
      : null;
    this.render();
  }

  flyTo(lat: number, lng: number, height: number) {
    this.fetchAhead(lat, lng, height);
    this.widget.camera.flyTo({
      destination: this.C.Cartesian3.fromDegrees(lng, lat, height),
      duration: this.options.reducedMotion ? 0 : 1.1,
    });
    this.render();
  }

  /** Cesium asks for the pictures of a place only when the camera is there. Asked for at the start of the flight, they wait in the browser's cache. */
  private fetchAhead(lat: number, lng: number, height: number) {
    const { canvas, camera } = this.widget;
    const fovy = (camera.frustum as C.PerspectiveFrustum).fovy ?? 1;
    const metres = (2 * height * Math.tan(fovy / 2)) / (canvas.clientHeight || 1); // on the ground, for one pixel
    const level = aheadLevel(metres, lat, this.lowPower, SATELLITE_LEVELS);
    if (level < 8) return; // the whole-Earth picture is enough up there
    // A few coarse pictures first, so that something is there at once
    for (const z of [level - 2, level])
      for (const { x, y } of tilesAround(lat, lng, z, (canvas.clientWidth * metres) / 2, (canvas.clientHeight * metres) / 2)) this.fetchTile(z, x, y);
  }

  private fetchTile(z: number, x: number, y: number) {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.src = SATELLITE.replace("{z}", `${z}`).replace("{y}", `${y}`).replace("{x}", `${x}`);
  }

  zoom(factor: number) {
    const { C } = this;
    const { camera } = this.widget;
    const at = camera.positionCartographic;
    const height = C.Math.clamp(at.height * factor, 2000, EARTH_RADIUS * 6);
    camera.flyTo({ destination: C.Cartesian3.fromRadians(at.longitude, at.latitude, height), duration: this.options.reducedMotion ? 0 : 0.45 });
    this.render();
  }

  set2D(flat: boolean) {
    const { scene } = this.widget;
    const seconds = this.options.reducedMotion ? 0 : 1;
    if (flat) scene.morphTo2D(seconds);
    else scene.morphTo3D(seconds);
    this.render();
  }

  /** Whole Earth in view. Starts where day meets night so both sides are visible. */
  home(duration = this.options.reducedMotion ? 0 : 1.4) {
    const now = new Date();
    const noonLng = 180 - ((now.getUTCHours() + now.getUTCMinutes() / 60) / 24) * 360;
    const lng = this.options.layer === "daynight" ? noonLng + 62 : 30;
    this.widget.camera.flyTo({ destination: this.C.Cartesian3.fromDegrees(lng, 22, this.framingHeight()), duration });
    this.render();
  }

  /** Camera height at which the globe fills the wanted share of the canvas. */
  private framingHeight() {
    const { canvas, camera } = this.widget;
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const radius = Math.min(h * 0.42, w * 0.44);
    const fovy = (camera.frustum as C.PerspectiveFrustum).fovy ?? 1;
    const angle = Math.atan((radius / (h / 2)) * Math.tan(fovy / 2));
    return EARTH_RADIUS / Math.sin(angle) - EARTH_RADIUS;
  }

  private bindInput() {
    const { C, widget, options } = this;
    const handler = new C.ScreenSpaceEventHandler(widget.canvas);
    handler.setInputAction(({ position }: C.ScreenSpaceEventHandler.PositionedEvent) => {
      const picked = widget.scene.pick(position, 12, 12) as { id?: { place?: string; city?: City } } | undefined;
      if (picked?.id?.place) return options.onPickPlace(picked.id.place);
      if (picked?.id?.city) return options.onPickCity(picked.id.city);
      const point = widget.camera.pickEllipsoid(position);
      if (!point) return;
      const at = C.Cartographic.fromCartesian(point);
      options.onPickSurface(C.Math.toDegrees(at.latitude), C.Math.toDegrees(at.longitude));
    }, C.ScreenSpaceEventType.LEFT_CLICK);
    this.disposers.push(() => handler.destroy());

    this.disposers.push(widget.camera.moveEnd.addEventListener(() => this.updateLabels()));

    const observer = new ResizeObserver(() => this.render());
    observer.observe(widget.container);
    this.disposers.push(() => observer.disconnect());

    // Do not spend GPU time while the globe is scrolled out of view.
    const visibility = new IntersectionObserver(([entry]) => {
      widget.useDefaultRenderLoop = entry.isIntersecting;
    });
    visibility.observe(widget.container);
    this.disposers.push(() => visibility.disconnect());
  }

  private watchTiles() {
    const { widget, options } = this;
    const removeReady = widget.scene.globe.tileLoadProgressEvent.addEventListener((queued: number) => {
      if (queued > 0) return;
      removeReady();
      options.onReady();
    });
    // Slow tile servers must not keep the loading state up forever.
    const timer = setTimeout(() => options.onReady(), 6000);
    this.disposers.push(() => clearTimeout(timer));
    const tick = setInterval(() => this.render(), 60000); // keeps the day/night line current
    this.disposers.push(() => clearInterval(tick));
  }

  /**
   * The name as one picture. Cesium's own labels place every letter separately,
   * which breaks Arabic: its letters have to join.
   */
  private drawName(city: City) {
    const { C } = this;
    const scale = Math.max(1, this.widget.resolutionScale);
    return C.writeTextToCanvas(city.name, {
      font: `${city.capital ? 600 : 500} ${14 * scale}px ${this.font}`,
      fillColor: C.Color.WHITE,
      stroke: true,
      strokeColor: C.Color.fromCssColorString("#050b1c").withAlpha(0.85),
      strokeWidth: 4 * scale,
      padding: 1,
    })!;
  }

  /** City names for the area in view only, biggest first, more of them as you zoom in. */
  private updateLabels() {
    if (this.destroyed || !this.cities.length) return;
    const { C, widget, labels } = this;
    labels.removeAll();
    const height = widget.camera.positionCartographic.height;
    const view = widget.camera.computeViewRectangle();
    if (height < 9e6 && view) {
      const minPopulation = height > 4e6 ? 3e6 : height > 1.5e6 ? 6e5 : height > 5e5 ? 1e5 : 0;
      const at = new C.Cartographic();
      const taken: { x: number; y: number; half: number }[] = [];
      let shown = 0;
      for (const city of this.cities) {
        if (shown >= 70) break;
        if (city.population < minPopulation && !(city.capital && height < 6e6)) continue;
        C.Cartographic.fromDegrees(city.lng, city.lat, 0, at);
        if (!C.Rectangle.contains(view, at)) continue;
        // Bigger cities come first, so a name that would cover one already placed is the smaller town's.
        const position = C.Cartesian3.fromDegrees(city.lng, city.lat, 50);
        const spot = C.SceneTransforms.worldToWindowCoordinates(widget.scene, position);
        const half = city.name.length * 4 + 6;
        if (!spot || taken.some((o) => Math.abs(o.y - spot.y) < 18 && Math.abs(o.x - spot.x) < o.half + half)) continue;
        taken.push({ x: spot.x, y: spot.y, half });
        labels
          .add({
            id: { city },
            position,
            scale: 1 / Math.max(1, widget.resolutionScale),
          })
          .setImage(`${city.name}|${city.capital}`, () => this.drawName(city));
        shown++;
      }
    }
    this.render();
  }

  private render() {
    if (!this.destroyed) this.widget.scene.requestRender();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.disposers.forEach((d) => d());
    this.widget.destroy();
  }
}
