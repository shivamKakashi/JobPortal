import { Global, Module } from '@nestjs/common';
import { FileScanWorker } from './file-scan.worker';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';
import { LocalStorageController } from './local-storage.controller';
import { createStorage, OBJECT_STORAGE } from './storage';
import { createScanner, VIRUS_SCANNER } from './virus-scanner';

@Global()
@Module({
  controllers: [FilesController, LocalStorageController],
  providers: [
    { provide: OBJECT_STORAGE, useFactory: createStorage },
    { provide: VIRUS_SCANNER, useFactory: createScanner },
    FilesService,
    FileScanWorker,
  ],
  exports: [FilesService, OBJECT_STORAGE],
})
export class FilesModule {}
