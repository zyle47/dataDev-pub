from typing import Annotated, Literal, Union

from pydantic import BaseModel, Field, StringConstraints

Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Point = Annotated[list[int], Field(min_length=2, max_length=2)]


class Box(BaseModel):
    type: Literal["box"]
    x: int
    y: int
    w: int = Field(gt=0)
    h: int = Field(gt=0)
    label: Label


class Polygon(BaseModel):
    type: Literal["polygon"]
    points: list[Point] = Field(min_length=3)
    label: Label


AnnotationSchema = Annotated[Union[Box, Polygon], Field(discriminator="type")]
