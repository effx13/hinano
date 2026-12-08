import { HinanoRspackPlugin } from '@hinano/bundler-plugin/rspack'
import { rspack } from '@rspack/core'

export default {
  entry: './src/index.js',
  devServer: { port: 5323, host: 'localhost', client: { overlay: false } },
  plugins: [new rspack.HtmlRspackPlugin({ title: 'hinano + Rspack' }), new HinanoRspackPlugin()],
}
