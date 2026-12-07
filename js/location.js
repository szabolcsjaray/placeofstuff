class Place {
  constructor({
    name = '',
    parent = null,
    coordinates = {
      bottomLeft: { x: 0, y: 0, z: 0 },
      topRightFar: { x: 0, y: 0, z: 0 }
    },
    childPlaces = [],
    items = [],
    color = '#4aa3ff',
    verticallyDivided = false,
    frontSide = 'south'
  } = {}) {
    this.name = name;
    this.parent = parent;
    this.coordinates = coordinates;
    this.childPlaces = childPlaces;
    this.items = items;
    this.color = color;
    this.verticallyDivided = verticallyDivided;
    this.frontSide = frontSide;
  }
}

const Location = {
  Place,
};

export { Location };
