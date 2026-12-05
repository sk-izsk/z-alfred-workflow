import AppKit
let image = NSImage(size: NSSize(width: 512, height: 512))
image.lockFocus()
NSColor(calibratedRed: 0.14, green: 0.42, blue: 0.78, alpha: 1).setFill()
NSBezierPath(roundedRect: NSRect(x: 0, y: 0, width: 512, height: 512), xRadius: 100, yRadius: 100).fill()
let book = NSImage(systemSymbolName: "text.book.closed.fill", accessibilityDescription: "Dictionary")!
let config = NSImage.SymbolConfiguration(pointSize: 290, weight: .regular)
let symbol = book.withSymbolConfiguration(config.applying(NSImage.SymbolConfiguration(paletteColors: [.white])))!
symbol.draw(in: NSRect(x: 111,y: 85,width: 290,height: 340))
image.unlockFocus()
let rep = NSBitmapImageRep(data: image.tiffRepresentation!)!
try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
