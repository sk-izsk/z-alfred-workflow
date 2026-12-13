// Draws Flix's icon: a glossy rose-to-violet squircle with a film strip and a rounded play button.
// Run: swift scripts/icon.swift Assets/icon.png
import AppKit

let size: CGFloat = 1024
let output = URL(fileURLWithPath: CommandLine.arguments.dropFirst().first ?? "icon.png")
let space = CGColorSpace(name: CGColorSpace.sRGB)!
let canvas = CGContext(data: nil, width: Int(size), height: Int(size), bitsPerComponent: 8, bytesPerRow: 0,
                       space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!

func color(_ hex: UInt32, _ alpha: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255,
            blue: CGFloat(hex & 255) / 255, alpha: alpha)
}
func gradient(_ colors: [CGColor]) -> CGGradient {
    CGGradient(colorsSpace: space, colors: colors as CFArray, locations: nil)!
}

// macOS icon grid: 824 pt body centred in 1024, with a soft drop shadow.
let body = CGRect(x: 100, y: 100, width: 824, height: 824)
let squircle = CGPath(roundedRect: body, cornerWidth: 185, cornerHeight: 185, transform: nil)
canvas.saveGState()
canvas.setShadow(offset: CGSize(width: 0, height: -14), blur: 34, color: color(0x1A0533, 0.45))
canvas.addPath(squircle)
canvas.setFillColor(color(0x5B21B6))
canvas.fillPath()
canvas.restoreGState()

canvas.saveGState()
canvas.addPath(squircle)
canvas.clip()
canvas.drawLinearGradient(gradient([color(0xFF4D6D), color(0xC026D3), color(0x4F46E5)]),
                          start: CGPoint(x: body.minX, y: body.maxY), end: CGPoint(x: body.maxX, y: body.minY), options: [])
// Top sheen.
canvas.drawRadialGradient(gradient([color(0xFFFFFF, 0.32), color(0xFFFFFF, 0)]),
                          startCenter: CGPoint(x: 360, y: 900), startRadius: 0,
                          endCenter: CGPoint(x: 360, y: 900), endRadius: 620, options: [])

// Film strips along the top and bottom edges.
for y in [body.maxY - 118, body.minY + 40] {
    canvas.setFillColor(color(0x000000, 0.22))
    canvas.fill(CGRect(x: body.minX, y: y, width: body.width, height: 78))
    var x = body.minX + (body.width - (9 * 46 + 8 * 38)) / 2
    for _ in 0..<9 {
        canvas.addPath(CGPath(roundedRect: CGRect(x: x, y: y + 22, width: 46, height: 34),
                              cornerWidth: 9, cornerHeight: 9, transform: nil))
        x += 84
    }
    canvas.setFillColor(color(0xFFFFFF, 0.78))
    canvas.fillPath()
}
canvas.restoreGState()

// Inner rim light.
canvas.addPath(CGPath(roundedRect: body.insetBy(dx: 3, dy: 3), cornerWidth: 182, cornerHeight: 182, transform: nil))
canvas.setStrokeColor(color(0xFFFFFF, 0.28))
canvas.setLineWidth(6)
canvas.strokePath()

// Frosted disc with a rounded play triangle.
let centre = CGPoint(x: 512, y: 512)
canvas.saveGState()
canvas.setShadow(offset: CGSize(width: 0, height: -10), blur: 30, color: color(0x1E0B3A, 0.45))
canvas.addEllipse(in: CGRect(x: centre.x - 205, y: centre.y - 205, width: 410, height: 410))
canvas.setFillColor(color(0xFFFFFF, 0.2))
canvas.fillPath()
canvas.restoreGState()
canvas.addEllipse(in: CGRect(x: centre.x - 205, y: centre.y - 205, width: 410, height: 410))
canvas.setStrokeColor(color(0xFFFFFF, 0.55))
canvas.setLineWidth(5)
canvas.strokePath()

let triangle = CGMutablePath()
let points = [CGPoint(x: centre.x - 62, y: centre.y + 112), CGPoint(x: centre.x - 62, y: centre.y - 112),
              CGPoint(x: centre.x + 128, y: centre.y)]
triangle.move(to: CGPoint(x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2))
for index in [1, 2, 0] {
    let next = points[(index + 1) % 3]
    triangle.addArc(tangent1End: points[index], tangent2End: next, radius: 34)
}
triangle.closeSubpath()
canvas.saveGState()
canvas.setShadow(offset: CGSize(width: 0, height: -6), blur: 16, color: color(0x2E1065, 0.4))
canvas.addPath(triangle)
canvas.setFillColor(color(0xFFFFFF))
canvas.fillPath()
canvas.restoreGState()

let image = canvas.makeImage()!
let data = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])!
try data.write(to: output)
print(output.path)
