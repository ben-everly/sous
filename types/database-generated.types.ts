export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      kitchens: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          name: string | null
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string | null
          owner_id?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string | null
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      meal_plan_slots: {
        Row: {
          created_at: string
          date: string
          id: string
          kitchen_id: string
          meal_type: Database['public']['Enums']['meal_type']
          position: number
          recipe_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          id?: string
          kitchen_id: string
          meal_type: Database['public']['Enums']['meal_type']
          position: number
          recipe_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          kitchen_id?: string
          meal_type?: Database['public']['Enums']['meal_type']
          position?: number
          recipe_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'meal_plan_slots_kitchen_id_fkey'
            columns: ['kitchen_id']
            isOneToOne: false
            referencedRelation: 'kitchens'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'meal_plan_slots_kitchen_id_fkey'
            columns: ['kitchen_id']
            isOneToOne: false
            referencedRelation: 'live_kitchens'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'meal_plan_slots_recipe_id_fkey'
            columns: ['recipe_id']
            isOneToOne: false
            referencedRelation: 'recipes'
            referencedColumns: ['id']
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      recipes: {
        Row: {
          contributor: string | null
          created_at: string
          description: string | null
          directions: NonNullable<Json>
          id: string
          ingredients: NonNullable<Json>
          name: string
          notes: string | null
          nutrition: Json | null
          slug: string
          source_url: string | null
          updated_at: string
          yield: string | null
        }
        ComputedFields: never
        Insert: {
          contributor?: string | null
          created_at?: string
          description?: string | null
          directions: NonNullable<Json>
          id?: string
          ingredients: NonNullable<Json>
          name: string
          notes?: string | null
          nutrition?: Json | null
          slug: string
          source_url?: string | null
          updated_at?: string
          yield?: string | null
        }
        Update: {
          contributor?: string | null
          created_at?: string
          description?: string | null
          directions?: NonNullable<Json>
          id?: string
          ingredients?: NonNullable<Json>
          name?: string
          notes?: string | null
          nutrition?: Json | null
          slug?: string
          source_url?: string | null
          updated_at?: string
          yield?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      live_kitchens: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          name: string | null
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          deleted_at?: string | null
          id?: string | null
          name?: string | null
          owner_id?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          deleted_at?: string | null
          id?: string | null
          name?: string | null
          owner_id?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      move_slot: {
        Args: {
          date: string
          id: string
          index: number
          meal_type: Database['public']['Enums']['meal_type']
        }
        Returns: {
          created_at: string
          date: string
          id: string
          kitchen_id: string
          meal_type: Database['public']['Enums']['meal_type']
          position: number
          recipe_id: string
          updated_at: string
        }[]
        SetofOptions: {
          from: '*'
          to: 'meal_plan_slots'
          isOneToOne: false
          isSetofReturn: true
        }
      }
      purge_kitchen: {
        Args: { kitchen_id: string }
        Returns: {
          created_at: string
          deleted_at: string | null
          id: string
          name: string | null
          owner_id: string
          updated_at: string
        }
        SetofOptions: {
          from: '*'
          to: 'kitchens'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      restore_kitchen: {
        Args: { kitchen_id: string }
        Returns: {
          created_at: string
          deleted_at: string | null
          id: string
          name: string | null
          owner_id: string
          updated_at: string
        }
        SetofOptions: {
          from: '*'
          to: 'kitchens'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      search_recipes: {
        Args: { query: string }
        Returns: {
          id: string
          name: string
          slug: string
        }[]
      }
      soft_delete_kitchen: {
        Args: { kitchen_id: string }
        Returns: {
          created_at: string
          deleted_at: string | null
          id: string
          name: string | null
          owner_id: string
          updated_at: string
        }
        SetofOptions: {
          from: '*'
          to: 'kitchens'
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      meal_type: 'breakfast' | 'lunch' | 'dinner'
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema['Enums']
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      meal_type: ['breakfast', 'lunch', 'dinner'],
    },
  },
} as const
