import { Module } from '@nestjs/common';
import { MichosgcService } from './michosgc.service';
import { GiftcodeCrawlerModule } from '../giftcode-crawler/giftcode-crawler.module';

@Module({
  imports: [GiftcodeCrawlerModule],
  providers: [MichosgcService],
  exports: [MichosgcService],
})
export class MichosgcModule {}
