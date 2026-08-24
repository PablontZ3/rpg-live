import { registerDecorator, ValidationOptions, ValidatorConstraint, ValidatorConstraintInterface, ValidationArguments } from 'class-validator';
import { Injectable } from '@nestjs/common';
import { ContentService } from '../../content/content.service';

type ContentType = 'races' | 'classes' | 'enemies' | 'items' | 'skills';

@ValidatorConstraint({ name: 'isValidContentId', async: false })
@Injectable()
export class IsValidContentIdConstraint implements ValidatorConstraintInterface {
  constructor(private readonly contentService: ContentService) {}

  validate(value: string, args: ValidationArguments) {
    const [contentType] = args.constraints as [ContentType];
    const item = this.contentService.findById(contentType, value);
    return item !== undefined;
  }

  defaultMessage(args: ValidationArguments) {
    const [contentType] = args.constraints as [ContentType];
    return `El ${contentType} con id '$value' no existe en el contenido`;
  }
}

/**
 * Decorador de validación personalizado para verificar que un ID de contenido existe.
 *
 * @example
 * export class CreateCharacterDto {
 *   @IsValidContentId('races')
 *   raceId: string;
 *
 *   @IsValidContentId('classes')
 *   classId: string;
 * }
 */
export function IsValidContentId(contentType: ContentType, validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      constraints: [contentType],
      validator: IsValidContentIdConstraint,
    });
  };
}
