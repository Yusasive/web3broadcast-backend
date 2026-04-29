import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";

export class ContactDto {
  @ApiProperty({ description: "Full name of the sender", example: "John Doe" })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @ApiProperty({
    description: "Email address of the sender",
    example: "john@example.com",
  })
  @IsEmail()
  email: string;

  @ApiProperty({
    description: "Subject of the message",
    example: "Partnership Inquiry",
  })
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  subject: string;

  @ApiProperty({
    description: "Message body",
    example: "Hello, I'd like to discuss...",
  })
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  message: string;
}

export class ContactResponseDto {
  @ApiProperty({
    example: "Your message has been sent. We will get back to you soon.",
  })
  message: string;
}
