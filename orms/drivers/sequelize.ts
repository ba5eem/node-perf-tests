import { DataTypes, Model, Sequelize, type ModelStatic } from 'sequelize';
import type { OrmDriver, UserRecord } from '../types.js';

interface UserModel extends Model<UserRecord, Omit<UserRecord, 'id'>>, UserRecord {}

export function createSequelizeDriver(connectionString: string): OrmDriver {
  let sequelize: Sequelize | null = null;
  let User: ModelStatic<UserModel> | null = null;

  const getUserModel = (): ModelStatic<UserModel> => {
    if (!User) {
      throw new Error('sequelize driver is not connected');
    }
    return User;
  };

  return {
    id: 'sequelize',
    label: 'Sequelize',

    async connect() {
      sequelize = new Sequelize(connectionString, {
        dialect: 'postgres',
        logging: false,
      });

      User = sequelize.define<UserModel>(
        'users',
        {
          id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
          },
          name: {
            type: DataTypes.STRING,
            allowNull: false,
          },
        },
        {
          tableName: 'users',
          timestamps: false,
        },
      );

      await sequelize.authenticate();
    },

    async insert(name: string): Promise<UserRecord> {
      const created = await getUserModel().create({ name });
      return { id: created.id, name: created.name };
    },

    async selectById(id: number): Promise<UserRecord | null> {
      const found = await getUserModel().findByPk(id);
      return found ? { id: found.id, name: found.name } : null;
    },

    async update(id: number, name: string): Promise<UserRecord> {
      await getUserModel().update({ name }, { where: { id } });
      return { id, name };
    },

    async delete(id: number): Promise<void> {
      await getUserModel().destroy({ where: { id } });
    },

    async disconnect() {
      if (sequelize) {
        await sequelize.close();
        sequelize = null;
        User = null;
      }
    },
  };
}
