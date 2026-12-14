export interface UserRecord {
  id: number;
  name: string;
}

export interface OrmDriver {
  readonly id: 'pg' | 'knex' | 'sequelize' | 'prisma';
  readonly label: string;
  connect(): Promise<void>;
  insert(name: string): Promise<UserRecord>;
  selectById(id: number): Promise<UserRecord | null>;
  update(id: number, name: string): Promise<UserRecord>;
  delete(id: number): Promise<void>;
  disconnect(): Promise<void>;
}
