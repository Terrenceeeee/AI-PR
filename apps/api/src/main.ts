// 导入 Nest 内置日志工具
import { Logger } from '@nestjs/common';
// 导入 Nest 工厂，用来创建 Nest 应用实例
import { NestFactory } from '@nestjs/core';
// 导入根模块，Nest 一切模块的入口根模块
import { AppModule } from './app.module';

// 定义启动函数，bootstrap 是 Nest 约定的启动入口
async function bootstrap(): Promise<void> {
  // ========== 创建 Nest 应用实例 ==========
  // NestFactory.create(根模块, 配置项)
  // AppModule 是整个项目的根，Nest 从这里扫描所有 Controller / Service / Module
  // bufferLogs: true → 先缓存日志，等日志系统就绪后统一输出，避免启动阶段日志丢失
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  // 读取环境变量 PORT，没有就默认 3000 端口
  const port = Number(process.env.PORT ?? 3000);

  // ========== 设置全局路由前缀 ==========
  // 所有接口前面统一加上 /api
  // 例：原来 @Post('register') → 访问地址变成 POST /api/register
  app.setGlobalPrefix('api');

  // ========== 开启跨域 CORS ==========
  // origin：允许哪个前端域名访问后端接口
  // 优先读取 .env 的 CORS_ORIGIN；没有的话默认允许 http://localhost:5173（Vite 默认前端端口）
  app.enableCors({ origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173' });

  // 开启优雅关闭钩子：收到停止信号时，等待正在处理的请求、关闭数据库连接后再退出
  app.enableShutdownHooks();

  // ========== 启动 HTTP 服务，监听端口 ==========
  await app.listen(port);

  // 打印启动成功日志，标识来源为 Bootstrap
  Logger.log(`API listening on http://localhost:${port}/api`, 'Bootstrap');
}

// 调用启动函数，void 表示不捕获这个 Promise 返回值，直接执行启动
void bootstrap();
