// Share on X can rely on Android's system notification. Explicit copy
// buttons confirm both successful outcomes in the button itself.
export async function copyImage(png:Blob){
  try{
    await navigator.clipboard.write([new ClipboardItem({'image/png':png})])
    return /\bAndroid\b/i.test(navigator.userAgent)?'native':'copied'
  }catch{return 'failed'}
}
