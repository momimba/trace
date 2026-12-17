import Foundation
import CoreImage
let path = URL(fileURLWithPath: CommandLine.arguments[1])
guard let im = CIImage(contentsOf:path), let d = CIDetector(ofType:CIDetectorTypeQRCode, context:nil, options:[CIDetectorAccuracy:CIDetectorAccuracyHigh]) else { exit(2) }
let tags=d.features(in:im).compactMap{($0 as? CIQRCodeFeature)?.messageString}
if tags.count != 1 { exit(1) }
print(tags[0])
