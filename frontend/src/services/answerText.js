// Answers list their files underneath, so drop inline tags such as
// "【Source 1, Rental agreement】" or "[Source 2]". The last part hides a tag
// that is still arriving.
const TAG = /[ \t]*(?:【\s*(?:sources?|doc|\d)[^】]*】|\[\s*sources?\s*\d[^\]]*\](?!\()|\(\s*sources?\s*\d[^)]*\)|【[^】]*$)/giu

export const withoutSourceTags = text => text.replace(TAG, '')
