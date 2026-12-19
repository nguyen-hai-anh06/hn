import { toProxyImageUrl } from "@/lib/media-proxy";
import type { AnimalDetail } from "@/types/animal";

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 720;

function loadImageForCanvas(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timeout = setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timeout);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i] ?? "";
    const testLine = current ? `${current} ${word}` : word;
    if (ctx.measureText(testLine).width <= maxWidth) {
      current = testLine;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) {
        break;
      }
      current = word;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  } else if (lines.length === maxLines && words.length > 0) {
    const joinedWords = lines.join(" ").split(/\s+/).length;
    if (joinedWords < words.length) {
      const last = lines[maxLines - 1] ?? "";
      lines[maxLines - 1] = `${last.replace(/[.,;!?]+$/, "")}...`;
    }
  }

  return lines;
}

/**
 * Dựng ảnh Bưu thiếp thiên nhiên `hn` phong cách Giấy Dó trên HTML5 Canvas.
 */
export async function renderAnimalPostcardCanvas(animal: AnimalDetail): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Trình duyệt không hỗ trợ dựng ảnh Canvas.");
  }

  // Nền Giấy Dó ấm áp + viền khung di sản mảnh
  ctx.fillStyle = "#FAF6EE";
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  drawRoundedRect(ctx, 24, 24, CARD_WIDTH - 48, CARD_HEIGHT - 48, 24);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#E4DAC9";
  ctx.stroke();

  // Cột Trái: Khung ảnh loài vật
  const imgX = 56;
  const imgY = 56;
  const imgW = 540;
  const imgH = 608;

  ctx.save();
  drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 18);
  ctx.clip();
  ctx.fillStyle = "#F2EBE0";
  ctx.fillRect(imgX, imgY, imgW, imgH);

  let loadedImg: HTMLImageElement | null = null;
  for (const candidate of animal.images.slice(0, 3)) {
    const candidateSrc = toProxyImageUrl(candidate.thumbnail_url || candidate.url);
    if (!candidateSrc) continue;
    loadedImg = await loadImageForCanvas(candidateSrc);
    if (loadedImg) break;
  }

  if (loadedImg) {
    drawImageCover(ctx, loadedImg, imgX, imgY, imgW, imgH);
  } else {
    ctx.fillStyle = "#8A8072";
    ctx.font = '600 24px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(animal.canonical_name_vi, imgX + imgW / 2, imgY + imgH / 2);
    ctx.textAlign = "left";
  }
  ctx.restore();

  // Viền nhẹ quanh ảnh
  drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 18);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#E4DAC9";
  ctx.stroke();

  // Cột Phải: Nội dung Bưu thiếp
  const textX = 636;
  const maxTextW = CARD_WIDTH - textX - 60;
  let cursorY = 86;

  // Pill nhãn đặc trưng
  const tagText = animal.badges.is_vietnam_endemic
    ? "ĐẶC HỮU VIỆT NAM"
    : animal.entity_type === "extinct_animal"
      ? "ĐÃ TUYỆT CHỦNG"
      : animal.entity_type === "mythical_creature"
        ? "SINH VẬT THẦN THOẠI"
        : (animal.badges.taxonomy_class_vi || "MUÔN LOÀI").toUpperCase();

  ctx.font = '600 16px "Be Vietnam Pro", system-ui, sans-serif';
  const pillW = Math.min(maxTextW, ctx.measureText(tagText).width + 36);
  drawRoundedRect(ctx, textX, cursorY - 24, pillW, 36, 18);
  ctx.fillStyle = "#E6F3EF";
  ctx.fill();
  ctx.fillStyle = "#17594A";
  ctx.fillText(tagText, textX + 18, cursorY);
  cursorY += 66;

  // Tên chuẩn Tiếng Việt (Lora Bold)
  ctx.fillStyle = "#1E1B18";
  ctx.font = '700 48px "Lora", Georgia, serif';
  const titleLines = wrapTextLines(ctx, animal.canonical_name_vi, maxTextW, 2);
  for (const line of titleLines) {
    ctx.fillText(line, textX, cursorY);
    cursorY += 56;
  }

  // Tên Tiếng Anh + tên khoa học
  const subtitleParts = [animal.english_name, animal.scientific_name].filter(Boolean);
  if (subtitleParts.length > 0) {
    cursorY += 4;
    ctx.fillStyle = "#5E564C";
    ctx.font = 'italic 500 22px "Lora", Georgia, serif';
    const subLines = wrapTextLines(ctx, subtitleParts.join(" · "), maxTextW, 2);
    for (const line of subLines) {
      ctx.fillText(line, textX, cursorY);
      cursorY += 30;
    }
  }

  // Đường kẻ phân cách mảnh
  cursorY += 16;
  ctx.strokeStyle = "#E4DAC9";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(textX, cursorY);
  ctx.lineTo(textX + maxTextW, cursorY);
  ctx.stroke();
  cursorY += 42;

  // Mô tả ngắn
  if (animal.short_description_vi) {
    ctx.fillStyle = "#1E1B18";
    ctx.font = '400 23px "Be Vietnam Pro", system-ui, sans-serif';
    const descLines = wrapTextLines(ctx, animal.short_description_vi, maxTextW, 5);
    for (const line of descLines) {
      ctx.fillText(line, textX, cursorY);
      cursorY += 34;
    }
  }

  // Nguồn ảnh ở chân bên phải
  const firstImg = animal.images[0];
  if (firstImg) {
    ctx.fillStyle = "#6E655A";
    ctx.font = '400 15px "Be Vietnam Pro", system-ui, sans-serif';
    const attrText = [`Ảnh: ${firstImg.source_name}`, firstImg.license, firstImg.author]
      .filter(Boolean)
      .join(" · ");
    const attrLines = wrapTextLines(ctx, attrText, maxTextW - 150, 1);
    if (attrLines[0]) {
      ctx.fillText(attrLines[0], textX, CARD_HEIGHT - 74);
    }
  }

  // Dấu triện vuông Đỏ Son `hn` ở góc dưới phải
  const sealSize = 52;
  const sealX = CARD_WIDTH - 56 - sealSize;
  const sealY = CARD_HEIGHT - 56 - sealSize;

  drawRoundedRect(ctx, sealX, sealY, sealSize, sealSize, 13);
  ctx.fillStyle = "#C83E2B";
  ctx.fill();

  drawRoundedRect(ctx, sealX + 3, sealY + 3, sealSize - 6, sealSize - 6, 10);
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = "rgba(250, 246, 238, 0.45)";
  ctx.stroke();

  ctx.fillStyle = "#FAF6EE";
  ctx.font = '700 24px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("hn", sealX + sealSize / 2, sealY + 34);
  ctx.textAlign = "right";
  ctx.fillStyle = "#6E655A";
  ctx.font = '500 14px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText("Gọi tên, thấy muôn loài", sealX - 12, sealY + 32);
  ctx.textAlign = "left";

  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Không thể xuất ảnh PNG."));
      }
    }, "image/png");
  });
}
