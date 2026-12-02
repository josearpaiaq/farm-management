import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BreedsService } from './breeds.service';
import { CreateBreedDto } from './dto/create-breed.dto';
import { ListBreedsQueryDto } from './dto/list-breeds-query.dto';

@ApiTags('breeds')
@Controller('breeds')
export class BreedsController {
  constructor(private readonly breedsService: BreedsService) {}

  @Get()
  list(@Query() query: ListBreedsQueryDto) {
    return this.breedsService.list(query);
  }

  @Post()
  // Adds to the shared catalog; only removable directly in the database.
  create(@Body() dto: CreateBreedDto) {
    return this.breedsService.create(dto);
  }
}
