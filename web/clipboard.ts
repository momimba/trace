// Android shows a system clipboard confirmation over the share controls.
// Only show the in-button confirmation when the platform isn't doing so.
export async function copyImage(png:Blob){
  try{
    await navigator.clipboard.write([new ClipboardItem({'image/png':png})])
    return /\bAndroid\b/i.test(navigator.userAgent)?'native':'copied'
  }catch{return 'failed'}
}
