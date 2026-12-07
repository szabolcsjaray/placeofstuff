class Item {
  constructor(name, location = null) {
    this.name = name;
    this.location = location;
  }
}

const Stuff = {
  Item,
};

export { Stuff };
