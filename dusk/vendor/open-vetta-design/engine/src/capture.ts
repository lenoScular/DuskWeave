// html-to-image 1.11 的公开编码入口总会 fetch 图片，失败还会把空串缓存起来。
// 保留同一套计算样式、伪元素、字体和 SVG 序列化，只替换克隆后的素材内联步骤。
import { cloneNode } from "html-to-image/es/clone-node.js";
import { embedWebFonts } from "html-to-image/es/embed-webfonts.js";
import { checkCanvasDimensions, getImageSize, nodeToDataURL } from "html-to-image/es/util.js";

export const MAX_CAPTURE_PIXELS = 12_000_000;

async function decoded(images: HTMLImageElement[], waitForLayout = false): Promise<void> {
	if (!images.length) return;
	// 懒加载或未结束的请求不能一直占着画布的串行截图锁。
	let timer: number | undefined;
	try {
		await Promise.race([
			Promise.all(images.map((image) => image.decode())).then(async () => {
				if (waitForLayout) await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
			}),
			new Promise<never>((_, reject) => {
				timer = window.setTimeout(() => reject(new Error("画板图片尚未就绪")), 2500);
			}),
		]);
		if (images.some((image) => !image.complete || !image.naturalWidth || !image.naturalHeight)) {
			throw new Error("画板图片不可用");
		}
	} finally {
		window.clearTimeout(timer);
	}
}

/** rendered 只等到了组件和字体。必须在量尺寸和克隆样式之前，等图片和 onLoad 布局就绪。 */
export function waitForPictures(): Promise<void> {
	const images = Array.from(document.images);
	return decoded(images, images.some((image) => !image.complete));
}

function pixels(image: HTMLImageElement, ratio: number): string {
	const { naturalWidth: width, naturalHeight: height } = image;
	const scale = Math.min(
		1,
		Math.sqrt(MAX_CAPTURE_PIXELS / (width * height)),
		image.width && image.height ? ratio * Math.max(image.width / width, image.height / height) : 1,
	);
	const canvas = document.createElement("canvas");
	canvas.width = Math.ceil(width * scale);
	canvas.height = Math.ceil(height * scale);
	checkCanvasDimensions(canvas);
	try {
		const context = canvas.getContext("2d");
		if (!context) throw new Error("无法读取画板图片");
		context.drawImage(image, 0, 0, canvas.width, canvas.height);
		const value = canvas.toDataURL();
		if (!value.startsWith("data:image/")) throw new Error("画板图片编码失败");
		return value;
	} finally {
		canvas.width = canvas.height = 0;
	}
}

function pictureSource(image: HTMLImageElement): string {
	return image.currentSrc || image.src;
}

/** 只改离线副本。不能临时改活页面 src：会闪图、触发 React onLoad，且可能覆盖并发换图。 */
async function embedPictures(clone: HTMLElement, originals: NodeListOf<Element>, ratio: number): Promise<void> {
	const copies = clone.querySelectorAll("img, canvas, video");
	if (originals.length !== copies.length) throw new Error("截图期间画板图片已变化");
	const sources = new Map<string, HTMLImageElement>();
	for (const image of originals) {
		if (!(image instanceof HTMLImageElement)) continue;
		const url = pictureSource(image);
		const previous = sources.get(url);
		if (!previous || image.width > previous.width) sources.set(url, image);
	}
	// 按完整 URL 在单次截图内复用，不能跨稿件、跨截图或忽略查询串。
	const encoded = new Map<string, string>();
	const inline = async (url: string): Promise<string> => {
		if (url.startsWith("data:") || url.startsWith("#")) return url;
		const resolved = new URL(url, document.baseURI);
		const key = resolved.href;
		const known = encoded.get(key);
		if (known) return known;
		let image = sources.get(key);
		if (!image) {
			// CSS 背景和 SVG image 没有可 drawImage 的 HTML 节点。仅走同一预览内的图片加载，
			// 仍由 img-src、同源画布和原有租约约束，不开放 connect-src。
			if (resolved.protocol !== "blob:" && (resolved.protocol !== location.protocol || resolved.host !== location.host)) {
				throw new Error("画板图片不属于当前预览");
			}
			image = new Image();
			image.src = key;
			await decoded([image]);
		}
		const value = pixels(image, ratio);
		encoded.set(key, value);
		return value;
	};
	for (const source of clone.querySelectorAll("picture > source")) source.remove();
	for (const [index, original] of originals.entries()) {
		if (!(original instanceof HTMLImageElement)) continue;
		const copy = copies[index];
		if (!(copy instanceof HTMLImageElement) || copy.src !== original.src) throw new Error("截图期间画板图片已变化");
		copy.removeAttribute("srcset");
		copy.removeAttribute("loading");
		copy.src = await inline(pictureSource(original));
	}
	for (const svg of clone.querySelectorAll("image")) {
		if (!(svg instanceof SVGImageElement) || !svg.href.baseVal) continue;
		svg.href.baseVal = await inline(svg.href.baseVal);
	}
	const embedStyle = async (css: string): Promise<string> => {
		let updated = css;
		for (const [token, , url] of css.matchAll(/url\((["']?)(.*?)\1\)/g)) {
			if (url.startsWith("data:") || url.startsWith("#")) continue;
			updated = updated.replace(token, `url("${await inline(url)}")`);
		}
		return updated;
	};
	for (const element of clone.querySelectorAll<HTMLElement | SVGElement>('[style*="url("]')) {
		for (const prop of ["background-image", "mask-image", "border-image-source", "list-style-image", "content"]) {
			const css = element.style.getPropertyValue(prop);
			if (!css.includes("url(")) continue;
			const updated = await embedStyle(css);
			if (updated !== css) element.style.setProperty(prop, updated, element.style.getPropertyPriority(prop));
		}
	}
	// clonePseudoElements 把伪元素的计算样式放到单独的 style 里，而非宿主的 style 属性。
	for (const style of clone.querySelectorAll("style")) {
		const css = style.textContent;
		if (css?.includes("url(") && /^\.[\w-]+::?(before|after)\{/.test(css)) style.textContent = await embedStyle(css);
	}
}

export async function captureDocument(
	pixelRatio: number,
	includeStyleProperties: string[],
	jpegQuality?: number,
): Promise<string> {
	const root = document.documentElement;
	// html-to-image 克隆 canvas / video 时会把它们变成已内联的 img，也要计入对应位置。
	const originals = root.querySelectorAll("img, canvas, video");
	const images = Array.from(document.images);
	const urls = images.map(pictureSource);
	const { width, height } = getImageSize(root);
	const clone = await cloneNode(root, { includeStyleProperties }, true);
	if (!clone || !width || !height) throw new Error("画板尚未就绪");
	await embedPictures(clone, originals, pixelRatio);
	await embedWebFonts(clone, {});
	const bitmap = new Image();
	bitmap.src = await nodeToDataURL(clone, width, height);
	await bitmap.decode();
	if (
		document.images.length !== images.length ||
		images.some((image, index) =>
			image !== document.images[index] || !image.complete || !image.naturalWidth || urls[index] !== pictureSource(image),
		)
	) throw new Error("截图期间画板图片已变化");
	const canvas = document.createElement("canvas");
	canvas.width = width * pixelRatio;
	canvas.height = height * pixelRatio;
	checkCanvasDimensions(canvas);
	const context = canvas.getContext("2d");
	if (!context) throw new Error("无法生成画板快照");
	if (jpegQuality !== undefined) {
		context.fillStyle = "#ffffff";
		context.fillRect(0, 0, canvas.width, canvas.height);
	}
	context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	const result = canvas.toDataURL(jpegQuality === undefined ? "image/png" : "image/jpeg", jpegQuality);
	if (!result.startsWith("data:image/")) throw new Error("画板快照编码失败");
	return result;
}
