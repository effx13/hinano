import { NoahWebpackPlugin } from '@noah/bundler-plugin/webpack'
import HtmlWebpackPlugin from 'html-webpack-plugin'

export default {
  entry: './src/index.js',
  output: { clean: true },
  devServer: { port: 5322, host: 'localhost', hot: true, client: { overlay: false } },
  plugins: [new HtmlWebpackPlugin({ title: 'noah + webpack' }), new NoahWebpackPlugin()],
}
